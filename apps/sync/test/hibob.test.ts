import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { hibob } from "../src/ats/hibob.ts";
import { isMissing } from "../src/http.ts";
import { memory, refuse, web } from "./support.ts";

const read = (answer: () => Response) =>
  hibob
    .postings("acme")
    .pipe(Effect.provide([web(answer).layer, memory().layer]));

describe("hibob", () => {
  it.effect(
    "places an ad at its site in its country and links its page",
    Effect.fnUntraced(function* ads() {
      const [posting] = yield* read(() =>
        Response.json({
          jobAdDetails: [
            {
              country: "United Kingdom",
              id: "a1",
              payTransparencyMaxSalary: 90_000,
              payTransparencyMinSalary: 70_000,
              payTransparencySalaryCurrency: "GBP",
              payTransparencySalaryPayPeriod: "Annual",
              site: "Remote: UK",
              title: "Engineer",
              workspaceType: "Hybrid",
            },
          ],
        })
      );
      expect(posting).toMatchObject({
        locations: [{ name: "Remote: UK, United Kingdom" }],
        pay: [{ currency: "GBP", kind: "yearly", max: 90_000, min: 70_000 }],
        url: "https://acme.careers.hibob.com/jobs/a1",
        workplace: "hybrid",
      });
    })
  );

  it.effect(
    "reads a company HiBob refuses as one without a site",
    Effect.fnUntraced(function* unknown() {
      const error = yield* Effect.flip(read(() => refuse(401)));
      expect(isMissing(error)).toBe(true);
    })
  );
});
