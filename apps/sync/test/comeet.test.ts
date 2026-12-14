import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { comeet } from "../src/ats/comeet.ts";
import { memory, web } from "./support.ts";

describe("comeet", () => {
  it.effect(
    "takes a page saying the account is deactivated as a missing board",
    Effect.fnUntraced(function* deactivated() {
      const error = yield* comeet
        .postings("acme/00.000")
        .pipe(
          Effect.flip,
          Effect.provide([
            web(
              () =>
                new Response(
                  "<p>This Spark Hire Recruit account has been deactivated.</p>"
                )
            ).layer,
            memory().layer,
          ])
        );
      expect(error.status).toBe(404);
    })
  );
});
