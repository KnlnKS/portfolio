import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { leapsome } from "../src/ats/leapsome.ts";
import { memory, serving } from "./support.ts";

const API = "https://jobs.leapsome.com/api/ats/public/portal/acme";

describe("leapsome", () => {
  it.effect(
    "reads a posting as its page shows it, between the portal's shared opening and closing",
    Effect.fnUntraced(function* posting() {
      const [read] = yield* leapsome.postings("acme").pipe(
        Effect.provide([
          serving({
            [API]: {
              data: {
                postings: [
                  {
                    _id: "p1",
                    compensationTiers: [
                      {
                        currency: "cad",
                        interval: "annual",
                        max: 127_000,
                        min: 97_000,
                      },
                    ],
                    externalTitle: "People Partner",
                    locationName: "Toronto",
                    locationType: "hybrid",
                    publicSlug: "people-partner-2",
                  },
                ],
              },
            },
            [`${API}/postings/p1`]: {
              data: {
                posting: {
                  description: "<p>The role</p>",
                  location: {
                    administrativeDivision: "Ontario",
                    city: "Toronto",
                    country: "CA",
                  },
                },
                sharedClosingText: "<p>Apply</p>",
                sharedOpeningText: "<p>Our mission</p>",
              },
            },
          }).layer,
          memory().layer,
        ])
      );
      expect(read).toMatchObject({
        description: "<p>Our mission</p><p>The role</p><p>Apply</p>",
        locations: [{ address: "Toronto, Ontario, CA", name: "Toronto" }],
        pay: [{ currency: "CAD", kind: "yearly", max: 127_000, min: 97_000 }],
        url: "https://jobs.leapsome.com/acme/jobs/people-partner-2",
        workplace: "hybrid",
      });
    })
  );
});
