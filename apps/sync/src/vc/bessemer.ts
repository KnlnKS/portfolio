import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

export const bessemer: VcConnector = {
  investor: investor("Bessemer", "https://www.bvp.com"),
  portfolio: withBoard(
    sanityCompanies(
      "2e9xvz8g",
      `*[_type=="company"]{name,status,website,"description":shortDescription}`
    ),
    consider("https://jobs.bvp.com", "bessemer-ventures")
  ),
};
