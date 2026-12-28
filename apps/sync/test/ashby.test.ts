import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { ashby } from "../src/ats/ashby.ts";
import { memory, refuse, serving, web } from "./support.ts";

const BOARD =
  "https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true";

const spot = (location: string, ...address: readonly string[]) => {
  const [addressLocality, addressRegion, addressCountry] = address;
  return {
    address:
      address.length > 0
        ? { postalAddress: { addressCountry, addressLocality, addressRegion } }
        : null,
    location,
  };
};

describe("ashby", () => {
  it.effect(
    "states where each location is beside its name, each part once",
    Effect.fnUntraced(function* runs() {
      const [posting] = yield* ashby.postings("acme").pipe(
        Effect.provide([
          serving({
            [BOARD]: {
              jobs: [
                {
                  ...spot("San Jose", "San Jose", "CA", "United States"),
                  id: "1",
                  jobUrl: "https://jobs.ashbyhq.com/acme/1",
                  secondaryLocations: [
                    spot("Bulim Square", "Singapore", "Singapore", "Singapore"),
                    spot("Remote"),
                  ],
                  title: "Engineer",
                },
              ],
            },
          }).layer,
          memory().layer,
        ])
      );
      expect(posting?.locations).toStrictEqual([
        { address: "San Jose, CA, United States", name: "San Jose" },
        { address: "Singapore", name: "Bulim Square" },
        { address: "", name: "Remote" },
      ]);
    })
  );

  it.effect(
    "reads a board its API does not serve from the page people see",
    Effect.fnUntraced(function* hosted() {
      const PAGE = "https://jobs.ashbyhq.com/acme";
      const pages: Readonly<Record<string, string>> = {
        [PAGE]: `<script>window.__appData = ${JSON.stringify({
          jobBoard: {
            jobPostings: [
              {
                id: "1",
                locationName: "Berlin",
                secondaryLocations: [{ locationName: "Toronto" }],
                title: "Engineer",
                workplaceType: "Hybrid",
              },
            ],
          },
        })};\n</script>`,
        [`${PAGE}/1`]: `<script type="application/ld+json">${JSON.stringify({
          "@type": "JobPosting",
          baseSalary: {
            currency: "USD",
            value: { maxValue: 180_000, minValue: 160_000, unitText: "YEAR" },
          },
          datePosted: "2026-11-12",
          description: "Build",
        })}</script>`,
      };
      const postings = yield* ashby
        .postings("acme")
        .pipe(
          Effect.provide([
            web(({ url }) =>
              url in pages ? new Response(pages[url]) : refuse(404)
            ).layer,
            memory().layer,
          ])
        );
      expect(postings).toMatchObject([
        {
          department: "",
          description: "Build",
          id: "1",
          locations: [
            { address: "", name: "Berlin" },
            { address: "", name: "Toronto" },
          ],
          pay: [
            { currency: "USD", kind: "yearly", max: 180_000, min: 160_000 },
          ],
          postedAt: "2026-11-12",
          title: "Engineer",
          url: `${PAGE}/1`,
          workplace: "hybrid",
        },
      ]);
    })
  );
});
