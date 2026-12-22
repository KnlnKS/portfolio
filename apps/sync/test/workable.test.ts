import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { workable } from "../src/ats/workable.ts";
import { memory, serving } from "./support.ts";

const ACCOUNT =
  "https://apply.workable.com/api/v1/widget/accounts/acme?details=true";

const job = (fields: object) => ({
  shortcode: "ABC",
  title: "Engineer",
  url: "https://apply.workable.com/j/ABC",
  ...fields,
});

describe("workable", () => {
  it.effect(
    "lists the places a job shows, else the one it names, under every entry the feed repeats it in, and reads remote from telecommuting",
    Effect.fnUntraced(function* places() {
      const postings = yield* workable.postings("acme").pipe(
        Effect.provide([
          serving({
            [ACCOUNT]: {
              jobs: [
                job({
                  city: "Berlin",
                  country: "Germany",
                  locations: [
                    { city: "Warsaw", country: "Poland", region: "Masovian" },
                    { city: "Secret", country: "Nowhere", hidden: true },
                  ],
                  telecommuting: true,
                }),
                job({
                  city: "Berlin",
                  country: "Germany",
                  shortcode: "DEF",
                  state: "Berlin",
                }),
                job({
                  city: "Paris",
                  country: "France",
                  locations: [
                    { city: "Paris", country: "France", hidden: true },
                  ],
                }),
              ],
            },
          }).layer,
          memory().layer,
        ])
      );
      expect(postings.map(({ locations }) => locations)).toStrictEqual([
        [
          {
            address: "Warsaw, Masovian, Poland",
            name: "Warsaw, Masovian, Poland",
          },
          { address: "Paris, France", name: "Paris, France" },
        ],
        [{ address: "Berlin, Germany", name: "Berlin, Germany" }],
      ]);
      expect(postings.map(({ workplace }) => workplace)).toStrictEqual([
        "remote",
        null,
      ]);
    })
  );
});
