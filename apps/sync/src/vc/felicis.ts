import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

export const felicis: VcConnector = {
  investor: investor("Felicis", "https://www.felicis.com"),
  portfolio: withBoard(
    sanityCompanies(
      "ggsokyyr",
      `*[_type=="company"]{name,status,"website":websiteUrl,"description":excerpt}`
    ),
    consider("https://jobs.felicis.com", "felicis")
  ),
};
