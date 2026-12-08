import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

export const lightspeed: VcConnector = {
  investor: investor("Lightspeed", "https://lsvp.com"),
  portfolio: withBoard(
    sanityCompanies(
      "o3nypcvy",
      `*[_type=="company" && !(_id in path("drafts.**"))]{name,status,website,"description":pt::text(description)}`
    ),
    consider("https://jobs.lsvp.com", "lightspeed")
  ),
};
