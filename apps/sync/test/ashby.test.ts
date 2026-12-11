import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { ashby } from "../src/ats/ashby.ts";
import { memory, serving } from "./support.ts";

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
});
