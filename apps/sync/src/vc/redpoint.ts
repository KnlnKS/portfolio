import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { sanityCompanies } from "./sanity.ts";

export const redpoint: VcConnector = {
  investor: investor("Redpoint", "https://www.redpoint.com"),
  portfolio: withBoard(
    sanityCompanies(
      "22xmfoma",
      `*[_type=="company" && display != false]{"name":title,"website":link,"description":pt::text(excerpt[0..0])}`
    ),
    getro(189)
  ),
};
