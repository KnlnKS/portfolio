import { exitIn, investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

const OWN_PURCHASE = /,?\s*Acquired (?!by\b|in\b)[^,<]*/giu;

export const gvStatus = (exit?: string) =>
  exitIn(exit?.replaceAll(OWN_PURCHASE, ""));

export const gv: VcConnector = {
  investor: investor("GV", "https://www.gv.com"),
  portfolio: withBoard(
    sanityCompanies(
      "v5ygm6ip",
      `*[_type=="company"]{"name":string::split(name," *")[0],website,"status":acquiredBy}`,
      gvStatus
    ),
    consider("https://jobs.gv.com", "gv")
  ),
};
