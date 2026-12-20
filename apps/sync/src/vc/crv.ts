import { exitIn, investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { sanityCompanies } from "./sanity.ts";

export const crvStatus = (latest = "") =>
  exitIn(latest) ?? (/\bPartnered\b/u.test(latest) ? "private" : undefined);

export const crv: VcConnector = {
  investor: investor("CRV", "https://www.crv.com"),
  portfolio: sanityCompanies(
    "58537uhq",
    `*[_type=="company"]{name,website,"description":pt::text(about),"status":timeline[-1]}`,
    crvStatus
  ),
};
