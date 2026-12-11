import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanityCompanies } from "./sanity.ts";

export const amplify: VcConnector = {
  investor: investor("Amplify Partners", "https://www.amplifypartners.com"),
  portfolio: withBoard(
    sanityCompanies(
      "kcrxf13s",
      `*[_type=="portfolioCompany"]{name,status,website,"description":about}`
    ),
    consider("https://talent.amplifypartners.com", "amplify-partners")
  ),
};
