import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { capture, fetchText, maybe, parseJson } from "../http.ts";
import { remembered } from "../store.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.indexventures.com";

// Each company page describes itself as schema.org linked data.
const Profile = Schema.Struct({
  "@graph": Schema.Array(
    Schema.Struct({ "@type": Schema.String, url: maybe(Schema.String) })
  ),
});

const website = (path: string) => {
  const url = `${SITE}${path}`;
  return fetchText(url).pipe(
    Effect.flatMap((html) =>
      capture(
        url,
        html,
        /<script type="application\/ld\+json">(.*?)<\/script>/su
      )
    ),
    Effect.flatMap(parseJson(url, Profile)),
    Effect.map(
      ({ "@graph": graph }) =>
        graph.find((node) => node["@type"] === "Organization")?.url ?? undefined
    )
  );
};

export const indexVentures: VcConnector = {
  investor: investor("Index Ventures", SITE),
  portfolio: Effect.gen(function* portfolio() {
    const $ = load(yield* fetchText(`${SITE}/companies/`));
    const listed = $("li.js-company a")
      .toArray()
      .map((link) => ({
        // The link's first text node; a stock ticker may follow it.
        name: $(link).contents().first().text().trim(),
        path: $(link).attr("href") ?? "",
        // The same slot names acquirers and former names, without saying which.
        status: /^[A-Z]+:/u.test($(link).find(".ticker-symbol").text().trim())
          ? ("public" as const)
          : undefined,
      }));
    const websites = yield* remembered(
      "index-ventures",
      listed.map(({ path }) => path),
      Schema.String,
      website
    );
    return listed.map(({ name, path, status }) => ({
      name,
      status,
      website: websites.get(path) ?? undefined,
    }));
  }),
};
