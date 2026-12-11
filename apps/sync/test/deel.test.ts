import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { deel } from "../src/ats/deel.ts";
import { memory, refuse, web } from "./support.ts";

const BOARD = "https://jobs.deel.com/acme";
const JOB = "0a1b2c3d-0000-4000-8000-000000000001";
const JOB_PAGE = `${BOARD}/job-details/${JOB}/overview`;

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
    "lists the jobs a board's structured data names and reads each job's posting",
    Effect.fnUntraced(function* board() {
      const postings = yield* deel.postings("acme").pipe(
        Effect.provide([
          site({
            [BOARD]: described({
              "@type": "ItemList",
              itemListElement: [{ url: JOB_PAGE }],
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
          }).layer,
          memory().layer,
        ])
      );
      expect(postings).toMatchObject([
        {
          id: JOB,
          locations: [{ address: "", name: "Remote" }],
          pay: [{ currency: "GBP", max: 90_000, min: 70_000 }],
        },
      ]);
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
