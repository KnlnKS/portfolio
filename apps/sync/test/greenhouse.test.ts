import { describe, expect, it } from "@effect/vitest";
import { formatSalary, minimumUsd } from "@portfolio/core/salary";
import { Effect } from "effect";

import { greenhouse } from "../src/ats/greenhouse.ts";
import { memory, refuse, serving, web } from "./support.ts";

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

const stripeDetail = (id: number, fields: object, team = "Payments") =>
  new Response(
    `<script type="application/ld+json">${JSON.stringify({
      "@type": "JobPosting",
      identifier: { value: String(id) },
      url: `https://stripe.com/careers/listing/engineer/${id}`,
      baseSalary: {
        currency: "USD",
        value: { minValue: 100_000, maxValue: 140_000, unitText: "YEAR" },
      },
      ...fields,
    })}</script><h3>Team</h3></dt><dd>${team}</dd>For sales roles, the range provided is OTE. Office-assigned Stripes spend at least 50% of the time in a given month in their local office.`
  );

it.effect(
  "checks Stripe placeholders against the matching listing and separates remote pay from offices",
  () =>
    Effect.gen(function* stripe() {
      const posts = ["N/A", "Remote", "LOCATION", "London", "SEA", "TOR"].map(
        (location, index) => ({
          ...job(index, location),
          absolute_url: `https://stripe.com/jobs/search?gh_jid=${index}`,
          internal_job_id: 100 + index,
        })
      );
      const office = {
        address: { addressLocality: "Toronto", addressCountry: "CA" },
      };
      const us = { name: "United States" };
      const pages = [
        stripeDetail(0, {
          jobLocation: office,
          jobLocationType: "TELECOMMUTE",
          applicantLocationRequirements: us,
        }),
        stripeDetail(
          1,
          {
            jobLocationType: "TELECOMMUTE",
            applicantLocationRequirements: [us, { name: "Canada" }],
          },
          "Sales"
        ),
        new Response("<title>Stripe Careers | Open Roles</title>"),
        refuse(503),
        stripeDetail(8, { jobLocation: office }),
      ];
      const site = web(({ url }) =>
        url === BOARD.replace("acme", "stripe")
          ? Response.json({ jobs: posts })
          : (pages[Number(new URL(url).searchParams.get("gh_jid"))] ??
            refuse(404))
      );
      const ads = yield* greenhouse
        .postings("stripe")
        .pipe(Effect.provide([site.layer, memory().layer]));
      expect(
        ads.map(({ requisition, workplace, locations, pay }) => [
          requisition,
          workplace,
          locations.map(({ name }) => name),
          pay[0]?.min,
        ])
      ).toEqual([
        ["100", "hybrid", ["Toronto, CA"], undefined],
        ["100", "remote", ["United States"], 100_000],
        ["101", "remote", ["United States"], 100_000],
        ["101", "remote", ["Canada"], undefined],
        ["103", null, ["London"], undefined],
      ]);
      expect(ads[1]?.pay[0]?.kind).toBe("yearly");
      expect(ads[2]?.pay[0]?.kind).toBe("onTarget");
      expect(ads[0]?.url).toBe("https://stripe.com/careers/listing/engineer/0");
      expect(site.asked).toHaveLength(6);
    })
);
