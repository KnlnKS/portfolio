import { Effect } from "effect";

import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

export const felicis: VcConnector = {
  investor: investor("Felicis", "https://www.felicis.com"),
  portfolio: Effect.gen(function* portfolio() {
    return withBoard(
      yield* sanityCompanies(
        "ggsokyyr",
        `*[_type=="company"]{name,status,"website":websiteUrl,"description":excerpt}`
      ),
      yield* consider("https://jobs.felicis.com", "felicis")
    );
  }),
};
