import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

export const firstRound: VcConnector = {
  investor: investor("First Round", "https://www.firstround.com"),
  portfolio: withBoard(
    sanityCompanies(
      "m6i10uln",
      `*[_type=="company"]{"name":title,status,website}`
    ),
    consider("https://jobs.firstround.com", "first-round-capital")
  ),
};
