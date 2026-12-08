import { Effect } from "effect";

import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { sanityCompanies } from "./sanity.ts";

export const accel: VcConnector = {
  investor: investor("Accel", "https://www.accel.com"),
  portfolio: Effect.gen(function* portfolio() {
    return withBoard(
      yield* sanityCompanies(
        "458oembh",
        `*[_type=="company" && archived != true]{name,"status":coalesce(secondaryExitType,firstExitType,select(currentStatus=>"active")),"description":pt::text(shortDescription[0..0]),"website":websiteUrl}`
      ),
      yield* getro(8672)
    );
  }),
};
