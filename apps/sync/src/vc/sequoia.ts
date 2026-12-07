import { Effect, Schema } from "effect";

import { capture, fetchJson, fetchText, maybe } from "../http.ts";
import { EXITS, investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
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

export const sequoia: VcConnector = {
  investor: investor("Sequoia", "https://sequoiacap.com"),
  portfolio: Effect.gen(function* portfolio() {
    const index = yield* capture(
      PAGE,
      yield* fetchText(PAGE),
      /<meta name="framer-search-index" content="([^"]+)"/u
    );
    const pages = yield* fetchJson(index, SearchIndex);
    const listed = Object.entries(pages).flatMap(([path, { p, title }]) => {
      const lines = (p ?? []).slice(NAVIGATION);
      return path.startsWith("/companies/")
        ? [
            {
              description: lines.find((line) => !DOMAIN.test(line)),
              name: (title ?? "").replace(/ \| Sequoia Capital$/u, ""),
              status:
                EXITS[
                  lines.findLast((line) => EXIT.test(line))?.split(" ")[0] ?? ""
                ],
              website: lines.find((line) => DOMAIN.test(line)),
            },
          ]
        : [];
    });
    return withBoard(
      listed,
      yield* consider("https://jobs.sequoiacap.com", "sequoia-capital")
    );
  }),
};
