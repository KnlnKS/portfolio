import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { sanityCompanies } from "./sanity.ts";

export const greylock: VcConnector = {
  investor: investor("Greylock", "https://greylock.com"),
  portfolio: sanityCompanies(
    "uz672vkd",
    `*[_type=="portfolioCompany"]{name,status,website,"description":tagline}`
  ),
};
