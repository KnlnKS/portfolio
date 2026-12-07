import type { CompanyStatus } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { capture, fetchJson, fetchText, maybe } from "../http.ts";
import { investor, withStatus } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const PAGE = "https://sequoiacap.com/our-companies?spotlight=no";
const DOMAIN = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/iu;
const NAVIGATION = 5;
// A company's page dates its exits, as "IPO 2012" then "Acquired 2014".
const EXIT = /^(?:Acquired|IPO) \d{4}$/u;
const STATUS: Record<string, CompanyStatus> = {
  Acquired: "acquired",
  IPO: "public",
};

// The site's own search index: one entry per page, its text as loose strings.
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
    // The index is republished under a new hashed URL on every site deploy.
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
                STATUS[
                  lines.findLast((line) => EXIT.test(line))?.split(" ")[0] ?? ""
                ],
              website: lines.find((line) => DOMAIN.test(line)),
            },
          ]
        : [];
    });
    return withStatus(
      [
        ...listed,
        ...(yield* consider("https://jobs.sequoiacap.com", "sequoia-capital")),
      ],
      listed
    );
  }),
};
