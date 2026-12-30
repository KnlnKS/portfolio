import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { sanityCompanies } from "./sanity.ts";

export const dragonfly: VcConnector = {
  investor: investor("Dragonfly", "https://www.dragonfly.com"),
  portfolio: withBoard(
    sanityCompanies(
      "oqc9t74k",
      `*[_type=="portfolioItem"]{"name":string::split(title," [")[0],description,"website":link.linkHref,"status":select(title match "acquired"=>"acquired")}`
    ),
    getro(1118)
  ),
};
