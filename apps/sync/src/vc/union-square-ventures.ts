import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

export const unionSquareVentures: VcConnector = {
  investor: investor("Union Square Ventures", "https://www.usv.com"),
  portfolio: withBoard(
    sanityCompanies(
      "2r1amp8c",
      `*[_type=="company" && defined(name)]{name,description,"website":coalesce(website,url),"status":select(currentStage in ["early","growth"]=>"active",currentStage)}`
    ),
    consider("https://jobs.usv.com", "union-square-ventures")
  ),
};
