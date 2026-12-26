import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { lever } from "../src/ats/lever.ts";
import { memory, serving } from "./support.ts";

const BOARD = "https://api.lever.co/v0/postings/acme?mode=json";

describe("lever", () => {
  it.effect(
    "gives a posting's country to the one place it names, and not to a list of places",
    Effect.fnUntraced(function* countries() {
      const postings = yield* lever.postings("acme").pipe(
        Effect.provide([
          serving({
            [BOARD]: [
              ["Paris"],
              ["London or Paris"],
              ["Lyon / Paris"],
              ["London", "Paris"],
              ["Orlando"],
            ].map((allLocations, id) => ({
              categories: { allLocations },
              country: "FR",
              hostedUrl: `https://jobs.lever.co/acme/${id}`,
              id: String(id),
              text: "Engineer",
            })),
          }).layer,
          memory().layer,
        ])
      );
      expect(
        postings.map(({ locations }) => locations.map(({ country }) => country))
      ).toStrictEqual([
        ["FR"],
        [undefined],
        [undefined],
        [undefined, undefined],
        ["FR"],
      ]);
    })
  );
});
