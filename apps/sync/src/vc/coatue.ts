import { Effect, Schema } from "effect";

import { fetchJson, maybe, paged } from "../http.ts";
import { investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";

// Fixed by the server.
const PAGE = 48;

const List = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      status: maybe(Schema.String),
      url: maybe(Schema.String),
    })
  ),
  total: Schema.Number,
});

export const coatue: VcConnector = {
  investor: investor("Coatue", "https://www.coatue.com"),
  portfolio: paged(
    (page) =>
      fetchJson(
        `https://www.coatue.com/api/portfolio-grid-item-list?skip=${page * PAGE}`,
        List
      ),
    (first) => Math.ceil(first.total / PAGE)
  ).pipe(
    Effect.map((pages) =>
      pages.flatMap(({ items }) =>
        // The only other status, "Exit", covers IPOs and acquisitions alike.
        items.map(({ name, status, url }): PortfolioCompany => ({
          name,
          status: status === "Active" ? "active" : undefined,
          website: url ?? undefined,
        }))
      )
    )
  ),
};
