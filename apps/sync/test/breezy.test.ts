import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { breezy } from "../src/ats/breezy.ts";
import { memory, serving } from "./support.ts";

const BOARD = "https://acme.breezy.hr/json?verbose=true";

const position = (fields: object) => ({
  id: "p1",
  name: "Engineer",
  url: "https://acme.breezy.hr/p/p1-engineer",
  ...fields,
});

const read = (positions: readonly object[]) =>
  breezy
    .postings("acme")
    .pipe(
      Effect.provide([serving({ [BOARD]: positions }).layer, memory().layer])
    );

describe("breezy", () => {
  it.effect(
    "keeps the shared region on every town in a city field",
    Effect.fnUntraced(function* towns() {
      const [posting] = yield* read([
        position({
          location: {
            city: "New Buffalo/Berrien Springs/Niles",
            state: { name: "Michigan" },
            country: { name: "United States" },
          },
        }),
      ]);
      expect(posting?.locations.map(({ name }) => name)).toEqual([
        "New Buffalo, Michigan, United States",
        "Berrien Springs, Michigan, United States",
        "Niles, Michigan, United States",
      ]);
    })
  );
  it.effect(
    "reads the pay a position states, in a range, from a floor or as one figure",
    Effect.fnUntraced(function* pay() {
      const postings = yield* read(
        [
          "€85,000 – €105,000 / year",
          "$2,000+ / month",
          "A$55 / hour",
          "Competitive",
        ].map((salary) => position({ salary }))
      );
      expect(postings.map((posting) => posting.pay)).toStrictEqual([
        [{ currency: "EUR", kind: "yearly", max: 105_000, min: 85_000 }],
        [{ currency: "USD", kind: "yearly", max: 24_000, min: 24_000 }],
        [{ currency: "AUD", kind: "hourly", max: 114_400, min: 114_400 }],
        [],
      ]);
    })
  );

  it.effect(
    "takes the workplace from how a position is arranged before its remote flag",
    Effect.fnUntraced(function* workplaces() {
      const postings = yield* read([
        position({
          location: { is_remote: true, remote_details: { value: "hybrid" } },
        }),
        position({
          location: { remote_details: { value: "remote-location" } },
        }),
        position({ location: { is_remote: true } }),
        position({ location: { city: "Berlin", is_remote: false } }),
      ]);
      expect(postings.map(({ workplace }) => workplace)).toStrictEqual([
        "hybrid",
        "remote",
        "remote",
        null,
      ]);
    })
  );
});
