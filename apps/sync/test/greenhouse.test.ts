import { describe, expect, it } from "@effect/vitest";
import { formatSalary, minimumUsd } from "@portfolio/core/salary";
import { Effect } from "effect";

import { greenhouse } from "../src/ats/greenhouse.ts";
import { memory, serving } from "./support.ts";

const BOARD =
  "https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true&pay_transparency=true";

const job = (id: number, location: string, ...offices: readonly string[]) => ({
  absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${id}`,
  id,
  location: { name: location },
  offices: offices.map((name) => ({ name })),
  title: "Engineer",
});

const paid = (currency_type: string, cents: number) => ({
  ...job(1, "Tokyo"),
  pay_input_ranges: [
    { currency_type, max_cents: cents, min_cents: cents, title: "Salary" },
  ],
});

const read = (jobs: readonly object[]) =>
  greenhouse
    .postings("acme")
    .pipe(
      Effect.provide([serving({ [BOARD]: { jobs } }).layer, memory().layer])
    );

describe("greenhouse", () => {
  it.effect("distinguishes the requisition from its public ads", () =>
    Effect.gen(function* requisitions() {
      const ads = yield* read([
        { ...job(1, "London"), internal_job_id: 17 },
        { ...job(2, "London"), internal_job_id: 17 },
        { ...job(3, "London"), internal_job_id: null },
      ]);
      expect(ads.map(({ id, requisition }) => [id, requisition])).toStrictEqual(
        [
          ["1", "17"],
          ["2", "17"],
          ["3", undefined],
        ]
      );
    })
  );

  it.effect(
    "separates enumerated states without splitting city and state pairs",
    Effect.fnUntraced(function* states() {
      const jobs = yield* read([
        job(1, "Illinois, Missouri, Alabama, Louisiana, or Tennessee"),
        job(2, "Boston, MA, or Austin, TX"),
      ]);
      expect(jobs.map((x) => x.locations.map((y) => y.name))).toEqual([
        ["Illinois", "Missouri", "Alabama", "Louisiana", "Tennessee"],
        ["Boston, MA, or Austin, TX"],
      ]);
    })
  );

  it.effect(
    "keeps the quoted amount when the board gives two possible pay types",
    Effect.fnUntraced(function* conditional() {
      const [posting] = yield* read([
        {
          ...job(1, "Boston"),
          pay_input_ranges: [
            {
              currency_type: "USD",
              max_cents: 20_000_000,
              min_cents: 15_000_000,
              title: "Zone 2 Pay Range",
              blurb:
                "Salary range for non-commissionable roles or on-target earnings for commissionable roles.",
            },
            {
              currency_type: "USD",
              max_cents: 18_000_000,
              min_cents: 13_000_000,
              title: "Zone 3 Pay Range",
            },
          ],
        },
      ]);
      expect(posting?.pay.map(({ kind }) => kind)).toStrictEqual([
        "baseOrTarget",
        "baseOrTarget",
      ]);
      const [pay] = posting?.pay ?? [];
      expect(formatSalary(pay ?? null)).toBe("$150–200k base or OTE");
      expect(minimumUsd(pay ?? null)).toBe(0);
    })
  );
  it.effect(
    "recognizes a range described as OTE even when it includes base pay",
    Effect.fnUntraced(function* earnings() {
      const [posting] = yield* read([
        {
          ...job(1, "Boston"),
          pay_input_ranges: [
            {
              currency_type: "USD",
              max_cents: 30_000_000,
              title: "Estimated Annual Pay Range",
              blurb:
                "<p>Below is the annual on-target earnings (OTE) range, comprised of base compensation and commissions.</p>",
            },
          ],
        },
      ]);
      expect(posting?.pay[0]?.label).toContain("OTE");
    })
  );

  it.effect(
    "takes a job's offices as its places only when its location names just a workplace",
    Effect.fnUntraced(function* runs() {
      const postings = yield* read([
        job(1, "Hybrid", "Lisbon, Portugal", "London, UK"),
        job(2, "Austin | Remote", "San Francisco, CA"),
      ]);
      expect(
        postings.map(({ locations }) => locations.map(({ name }) => name))
      ).toStrictEqual([
        ["Hybrid", "Lisbon, Portugal", "London, UK"],
        ["Austin", "Remote"],
      ]);
    })
  );

  it.effect(
    "reads a workplace from whatever field a board keeps it in",
    Effect.fnUntraced(function* runs() {
      const fields = [
        { name: "Work Arrangement", value: ["Hybrid"] },
        { name: "Job Type", value: "On-Site" },
        { name: "Working Model", value: ["3-Fully Remote"] },
        { name: "Location Category", value: "Remote, US" },
        { name: "Business Title", value: "Customer Support, Remote" },
      ];
      const postings = yield* read(
        fields.map((field, id) => ({
          ...job(id, "Austin"),
          metadata: [{ name: "Level", value: 3 }, field],
        }))
      );
      expect(postings.map(({ workplace }) => workplace)).toStrictEqual([
        "hybrid",
        "onsite",
        "remote",
        "remote",
        null,
      ]);
    })
  );

  it.effect(
    "reads pay in cents, but yen and forints as whole units as Greenhouse sends them",
    Effect.fnUntraced(function* runs() {
      const postings = yield* read([
        paid("USD", 15_000_000),
        paid("JPY", 7_000_000),
        paid("HUF", 15_805_300),
      ]);
      expect(postings.map(({ pay }) => pay[0]?.max)).toStrictEqual([
        150_000, 7_000_000, 15_805_300,
      ]);
    })
  );
});

it.effect(
  "applies a conditional earnings note only to the named department",
  () =>
    Effect.gen(function* sales() {
      const postings = yield* read(
        ["Sales", "Engineering"].map((name, id) => ({
          ...job(id, "Boston"),
          departments: [{ name }],
          pay_input_ranges: [
            {
              currency_type: "USD",
              min_cents: 22_000_000,
              max_cents: 30_000_000,
              title: "Annual Salary:",
              blurb:
                'For sales roles, the range provided is the role’s On Target Earnings ("OTE") range, including annual base salary.',
            },
          ],
        }))
      );
      expect(postings.map(({ pay }) => pay[0]?.label)).toStrictEqual([
        "Annual Salary: OTE",
        "Annual Salary:",
      ]);
    })
);
