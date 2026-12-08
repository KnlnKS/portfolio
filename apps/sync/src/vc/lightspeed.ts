import { Effect } from "effect";

import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

export const lightspeed: VcConnector = {
  investor: investor("Lightspeed", "https://lsvp.com"),
  portfolio: Effect.gen(function* portfolio() {
    return withBoard(
      yield* sanityCompanies(
        "o3nypcvy",
        `*[_type=="company" && !(_id in path("drafts.**"))]{name,status,website,"description":pt::text(description)}`
      ),
      yield* consider("https://jobs.lsvp.com", "lightspeed")
    );
  }),
};
