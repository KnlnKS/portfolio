import { INVESTOR_SORTS, STATUSES } from "@portfolio/core/domain";
import { ALL_INVESTORS } from "@portfolio/core/investors";
import type { InvestorQuery } from "@portfolio/core/investors";

import { among } from "../../routes.ts";
import type { InvestorsRoute } from "../../routes.ts";

export const toInvestorQuery = (
  search: (typeof InvestorsRoute.Type)["search"]
): InvestorQuery => ({
  q: search.q ?? "",
  sort: among(INVESTOR_SORTS, search.sort)[0] ?? ALL_INVESTORS.sort,
  status: among(STATUSES, search.status),
});
