import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { ashby } from "../src/ats/ashby.ts";
import { prepare } from "../src/normalize.ts";
import { salaryOf } from "../src/pay.ts";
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

const read = (jobs: readonly object[]) =>
  ashby
    .postings("acme")
    .pipe(
      Effect.provide([serving({ [BOARD]: { jobs } }).layer, memory().layer])
    );

describe("ashby", () => {
  it.effect(
    "uses an explicit base before OTE and ties earnings language to the quoted range",
    Effect.fnUntraced(function* earnings() {
      const jobs = [
        [
          "Total On-Target Earnings $120K – $275K",
          "",
          "An annual salary of $40,000 and total on-target earnings of up to $120,000-$275,000.",
        ],
        [
          "$120K base salary with up to $155k in incentives $120K – $275K",
          "",
          "",
        ],
        ["OTE $120K – $275K", "", ""],
        ["$120K – $275K", "OTE 50/50", ""],
        [
          "$120K – $275K",
          "",
          "Expected on target earnings for this role is $120,000-$275,000.",
        ],
        [
          "$120K – $275K",
          "Offers commission",
          "On-target earnings: $240,000-$550,000.",
        ],
      ].map(([summary, additionalInformation, descriptionHtml], id) => ({
        ...spot("Remote"),
        id: String(id),
        jobUrl: BOARD,
        title: "Sales",
        descriptionHtml,
        compensation: {
          compensationTiers: [
            {
              additionalInformation,
              components: [
                {
                  compensationType: "Salary",
                  summary,
                  minValue: 120_000,
                  maxValue: 275_000,
                  currencyCode: "USD",
                },
              ],
            },
          ],
        },
      }));
      expect(
        prepare(yield* read(jobs), 0).map(({ pay }) =>
          salaryOf(pay, { currencies: ["USD"], places: [] })
        )
      ).toMatchObject([
        { kind: "yearly", min: 40_000, max: 40_000 },
        { kind: "yearly", min: 120_000, max: 120_000 },
        { kind: "onTarget" },
        { kind: "onTarget" },
        { kind: "onTarget" },
        { kind: "yearly" },
      ]);
    })
  );

  it.effect(
    "keeps part-time and contract rates out of annual pay, even when the rate is in prose",
    Effect.fnUntraced(function* rates() {
      const jobs = ["Contract", "PartTime", "FullTime"].map(
        (employmentType, id) => ({
          ...spot("Remote"),
          employmentType,
          id: String(id),
          jobUrl: BOARD,
          title: "Therapist",
          descriptionHtml: "Hourly pay range: $77 - $105 per hour",
        })
      );
      const postings = yield* read(jobs);
      expect(prepare(postings, 0).map(({ pay }) => pay[0]?.kind)).toEqual([
        "casual",
        "casual",
        "hourly",
      ]);
    })
  );

  it.effect(
    "states where each location is beside its name, each part once",
    Effect.fnUntraced(function* runs() {
      const [posting] = yield* read([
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
      ]);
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
