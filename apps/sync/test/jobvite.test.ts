import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { jobvite } from "../src/ats/jobvite.ts";
import { memory, web } from "./support.ts";

const HOST = "https://jobs.jobvite.com";

const page = (from: number, to: number, total: number) => `
  <table>${Array.from(
    { length: to - from + 1 },
    (_, at) => `<a href="/acme/job/oJob${from + at}">Role</a>`
  ).join("")}</table>
  <div class="jv-pagination-text">
    ${from}-${to} of ${total}
  </div>`;

const JOB_PAGE = `
  <script type="application/ld+json">{"@type": "JobPosting", "datePosted": "2026-11-05"}</script>
  <h2 class="jv-header">
    Account Executive
  </h2>
  <p class="jv-job-detail-meta">
    Sales<span class='jv-inline-separator'></span>
    Raleigh, North Carolina
    <span class="jv-inline-separator"></span> Remote,
    United States
  </p>
  <div class="jv-job-detail-description">Sell</div>`;

describe("jobvite", () => {
  it.effect(
    "reads every page of a board, a job on two of them once, and each job's department and places, leaving out one that closed",
    Effect.fnUntraced(function* board() {
      const pages: Readonly<Record<string, string>> = {
        [`${HOST}/acme/search?p=0`]: page(1, 50, 52),
        [`${HOST}/acme/search?p=1`]: page(50, 52, 52),
      };
      const postings = yield* jobvite.postings("acme").pipe(
        Effect.provide([
          web(({ url }) => {
            if (url in pages) {
              return new Response(pages[url]);
            }
            return url === `${HOST}/acme/job/oJob7`
              ? Object.defineProperty(new Response(""), "url", {
                  value: `${HOST}/careers/acme/jobs?error=404`,
                })
              : new Response(JOB_PAGE);
          }).layer,
          memory().layer,
        ])
      );
      expect(postings).toHaveLength(51);
      expect(postings.at(-1)).toMatchObject({
        department: "Sales",
        description: "Sell",
        id: "oJob52",
        locations: [
          { address: "", name: "Raleigh, North Carolina" },
          { address: "", name: "Remote, United States" },
        ],
        pay: [],
        postedAt: "2026-11-05",
        title: "Account Executive",
        url: `${HOST}/acme/job/oJob52`,
        workplace: null,
      });
    })
  );
});
