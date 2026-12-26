import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { recruitee } from "../src/ats/recruitee.ts";
import { memory, serving } from "./support.ts";

const OFFERS = "https://acme.recruitee.com/api/offers/";

const offer = (fields: object) => ({
  careers_url: "https://acme.recruitee.com/o/engineer",
  id: 1,
  title: "Engineer",
  ...fields,
});

describe("recruitee", () => {
  it.effect(
    "reads pay given as text, the workplace an offer flags, and its places or else its city",
    Effect.fnUntraced(function* offers() {
      const postings = yield* recruitee.postings("acme").pipe(
        Effect.provide([
          serving({
            [OFFERS]: {
              offers: [
                offer({
                  hybrid: true,
                  locations: [
                    { city: "Amsterdam", country: "Netherlands" },
                    { city: "Berlin", country: "Germany" },
                  ],
                  remote: true,
                  salary: {
                    currency: "EUR",
                    kind: "yearly",
                    max: "5250",
                    min: "3750",
                    period: "month",
                  },
                }),
                offer({ city: "Paris", country: "France", remote: true }),
              ],
            },
          }).layer,
          memory().layer,
        ])
      );
      expect(
        postings.map(({ locations, pay, workplace }) => ({
          pay,
          places: locations.map(({ name }) => name),
          workplace,
        }))
      ).toStrictEqual([
        {
          pay: [{ currency: "EUR", kind: "yearly", max: 63_000, min: 45_000 }],
          places: ["Amsterdam, Netherlands", "Berlin, Germany"],
          workplace: "hybrid",
        },
        { pay: [], places: ["Paris, France"], workplace: "remote" },
      ]);
    })
  );

  it("finds a company's Recruitee site but not Recruitee's own hosts", () => {
    expect(
      recruitee.find(
        '<script src="https://acme.recruitee.com/api/offers/"></script><img src="https://app.recruitee.com/x.png"><script src="https://careers-analytics.recruitee.com/t.js"></script>'
      )
    ).toStrictEqual(["acme"]);
  });
});
