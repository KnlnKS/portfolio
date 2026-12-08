import { Effect, Schema } from "effect";

import { capture, fetchJson, fetchText, maybe } from "../http.ts";
import { investor, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const PAGE = "https://sequoiacap.com/our-companies?spotlight=no";
const DOMAIN = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/iu;
const NAVIGATION = 5;
const EXIT = /^(?:Acquired|IPO) \d{4}$/u;

const SearchIndex = Schema.Record(
  Schema.String,
  Schema.Struct({
    p: maybe(Schema.Array(Schema.String)),
    title: maybe(Schema.String),
  })
);

const listed = Effect.gen(function* listed() {
  const index = yield* capture(
    PAGE,
    yield* fetchText(PAGE),
    /<meta name="framer-search-index" content="([^"]+)"/u
  );
  const pages = yield* fetchJson(index, SearchIndex);
  return Object.entries(pages).flatMap(
    ([path, { p, title }]): PortfolioCompany[] => {
      const lines = (p ?? []).slice(NAVIGATION);
      return path.startsWith("/companies/")
        ? [
            {
              description: lines.find((line) => !DOMAIN.test(line)),
              name: (title ?? "").replace(/ \| Sequoia Capital$/u, ""),
              status: lines.some((line) => EXIT.test(line))
                ? "exited"
                : undefined,
              website: lines.find((line) => DOMAIN.test(line)),
            },
          ]
        : [];
    }
  );
});

export const sequoia: VcConnector = {
  investor: investor("Sequoia", "https://sequoiacap.com"),
  portfolio: withBoard(
    listed,
    consider("https://jobs.sequoiacap.com", "sequoia-capital")
  ),
};
