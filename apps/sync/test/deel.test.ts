import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { deel } from "../src/ats/deel.ts";
import { memory, refuse, web } from "./support.ts";

const BOARD = "https://jobs.deel.com/acme";
const JOB = "0a1b2c3d-0000-4000-8000-000000000001";
const JOB_PAGE = `${BOARD}/job-details/${JOB}/overview`;
const OTHER = "0a1b2c3d-0000-4000-8000-000000000002";
const OTHER_PAGE = `${BOARD}/job-details/${OTHER}/overview`;

const described = (value: object) =>
  `<html><script type="application/ld+json">{"@type":"Organization","name":"Acme"}</script><script type="application/ld+json">${JSON.stringify(value)}</script></html>`;

const site = (pages: Readonly<Record<string, string>>) =>
  web(({ url }) =>
    url in pages
      ? new Response(pages[url], { headers: { "content-type": "text/html" } })
      : refuse(404)
  );

describe("deel", () => {
  it.effect(
    "lists the jobs a board's structured data names, reads each job's posting, and calls a job remote only when every place it names is",
    Effect.fnUntraced(function* board() {
      const [posting, other] = yield* deel.postings("acme").pipe(
        Effect.provide([
          site({
            [BOARD]: described({
              "@type": "ItemList",
              itemListElement: [{ url: JOB_PAGE }, { url: OTHER_PAGE }],
            }),
            [JOB_PAGE]: described({
              "@type": "JobPosting",
              baseSalary: {
                currency: "GBP",
                value: { maxValue: 90_000, minValue: 70_000, unitText: "YEAR" },
              },
              employmentType: ["FULL_TIME"],
              jobLocation: [{ address: { addressLocality: "Remote" } }],
              title: "Engineer",
              url: JOB_PAGE,
            }),
            [OTHER_PAGE]: described({
              "@type": "JobPosting",
              jobLocation: [
                { address: { addressLocality: "Remote" } },
                { address: { addressLocality: "London" } },
              ],
              title: "Designer",
              url: OTHER_PAGE,
            }),
          }).layer,
          memory().layer,
        ])
      );
      expect(posting).toMatchObject({
        employment: "Full-time",
        id: JOB,
        pay: [{ currency: "GBP", max: 90_000, min: 70_000 }],
        workplace: "remote",
      });
      expect(other?.workplace).toBeNull();
    })
  );

  it.effect(
    "takes a page saying the board is not found as a missing board",
    Effect.fnUntraced(function* missing() {
      const error = yield* deel
        .postings("acme")
        .pipe(
          Effect.flip,
          Effect.provide([
            site({ [BOARD]: "<title>Job Board Not Found | Deel</title>" })
              .layer,
            memory().layer,
          ])
        );
      expect(error.status).toBe(404);
    })
  );
});
