import { describe, expect, it } from "@effect/vitest";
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

describe("greenhouse", () => {
  it.effect(
    "takes a job's offices as its places only when its location names just a workplace",
    Effect.fnUntraced(function* runs() {
      const postings = yield* greenhouse.postings("acme").pipe(
        Effect.provide([
          serving({
            [BOARD]: {
              jobs: [
                job(1, "Hybrid", "Lisbon, Portugal", "London, UK"),
                job(2, "Austin | Remote", "San Francisco, CA"),
              ],
            },
          }).layer,
          memory().layer,
        ])
      );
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
      const postings = yield* greenhouse.postings("acme").pipe(
        Effect.provide([
          serving({
            [BOARD]: {
              jobs: fields.map((field, id) => ({
                ...job(id, "Austin"),
                metadata: [{ name: "Level", value: 3 }, field],
              })),
            },
          }).layer,
          memory().layer,
        ])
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
      const postings = yield* greenhouse.postings("acme").pipe(
        Effect.provide([
          serving({
            [BOARD]: {
              jobs: [
                paid("USD", 15_000_000),
                paid("JPY", 7_000_000),
                paid("HUF", 15_805_300),
              ],
            },
          }).layer,
          memory().layer,
        ])
      );
      expect(postings.map(({ pay }) => pay[0]?.max)).toStrictEqual([
        150_000, 7_000_000, 15_805_300,
      ]);
    })
  );
});
