import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { breezy, breezyPay } from "../src/ats/breezy.ts";
import { memory, serving } from "./support.ts";

const BOARD = "https://acme.breezy.hr/json?verbose=true";

const position = (fields: object) => ({
  id: "p1",
  name: "Engineer",
  url: "https://acme.breezy.hr/p/p1-engineer",
  ...fields,
});

describe("breezy", () => {
  it("reads the pay a position states, in a range, from a floor or as one figure", () => {
    expect(breezyPay("€85,000 – €105,000 / year")).toStrictEqual([
      { currency: "EUR", max: 105_000, min: 85_000 },
    ]);
    expect(breezyPay("$2,000+ / month")).toStrictEqual([
      { currency: "USD", max: 24_000, min: 24_000 },
    ]);
    expect(breezyPay("$55 / hour")).toStrictEqual([
      { currency: "USD", max: 114_400, min: 114_400 },
    ]);
    expect(breezyPay("Competitive")).toStrictEqual([]);
  });

  it.effect(
    "takes the workplace from how a position is arranged before its remote flag",
    Effect.fnUntraced(function* workplaces() {
      const postings = yield* breezy.postings("acme").pipe(
        Effect.provide([
          serving({
            [BOARD]: [
              position({
                location: {
                  is_remote: true,
                  remote_details: { value: "hybrid" },
                },
              }),
              position({
                location: { remote_details: { value: "remote-location" } },
              }),
              position({ location: { is_remote: true } }),
              position({ location: { city: "Berlin", is_remote: false } }),
            ],
          }).layer,
          memory().layer,
        ])
      );
      expect(postings.map(({ workplace }) => workplace)).toStrictEqual([
        "hybrid",
        "remote",
        "remote",
        null,
      ]);
    })
  );

  it("finds a company's Breezy site but not Breezy's own hosts", () => {
    expect(
      breezy.find(
        '<a href="https://acme-labs.breezy.hr/">Jobs</a><img src="https://app.breezy.hr/x.png">'
      )
    ).toStrictEqual(["acme-labs"]);
  });
});
