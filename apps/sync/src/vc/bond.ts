import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { aside, investor, statusOf } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";

const Investments = Schema.Struct({
  data: Schema.Struct({
    investments_bond: Schema.Struct({
      edges: Schema.Array(
        Schema.Struct({
          node: Schema.Struct({ name: Schema.String, url: Schema.String }),
        })
      ),
    }),
  }),
});

export const bond: VcConnector = {
  investor: investor("BOND", "https://www.bondcap.com"),
  portfolio: fetchJson(
    "https://www.bondcap.com/assets/data/investments/index.json",
    Investments
  ).pipe(
    Effect.map(({ data }) =>
      data.investments_bond.edges.map(({ node }): PortfolioCompany => {
        const { name, note } = aside(node.name);
        return { name, status: statusOf(note), website: node.url };
      })
    )
  ),
};
