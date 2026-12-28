import { Effect, Schema } from "effect";

import { broken, fetchJson, maybe, paged } from "../http.ts";
import { investor, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const PRISMIC = "https://contrarycap-com.cdn.prismic.io/api/v2";
const PAGE = 100;

const Refs = Schema.Struct({
  refs: Schema.Array(
    Schema.Struct({ isMasterRef: maybe(Schema.Boolean), ref: Schema.String })
  ),
});

const Portcos = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      data: Schema.Struct({
        description: maybe(Schema.String),
        name: Schema.String,
        site: maybe(Schema.Struct({ url: maybe(Schema.String) })),
      }),
    })
  ),
  total_pages: Schema.Number,
});

const listed = Effect.gen(function* listed() {
  const { refs } = yield* fetchJson(PRISMIC, Refs);
  const master = refs.find(({ isMasterRef }) => isMasterRef)?.ref;
  if (master === undefined) {
    return yield* broken(PRISMIC, "No master ref to read from");
  }
  const search = (page: number) =>
    fetchJson(
      `${PRISMIC}/documents/search?${new URLSearchParams({
        page: `${page + 1}`,
        pageSize: `${PAGE}`,
        q: '[[at(document.type,"portco")]]',
        ref: master,
      }).toString()}`,
      Portcos
    );
  return yield* paged(
    search,
    (first) => first.total_pages,
    ({ results }) =>
      results.map(
        ({ data: { description, name, site } }): PortfolioCompany => ({
          description,
          name,
          website: site?.url,
        })
      )
  );
});

export const contrary: VcConnector = {
  investor: investor("Contrary", "https://contrary.com"),
  portfolio: withBoard(
    listed,
    consider("https://jobs.contrary.com", "contrary")
  ),
};
