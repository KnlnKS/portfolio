import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { capture, fetchText, maybe, parseJson } from "../http.ts";
import { exitIn, investor, lookedUp } from "./connector.ts";
import type { Profile, VcConnector } from "./connector.ts";

const SITE = "https://www.indexventures.com";

const LinkedData = Schema.Struct({
  "@graph": Schema.Array(
    Schema.Struct({
      "@type": Schema.String,
      description: maybe(Schema.String),
      url: maybe(Schema.String),
    })
  ),
});

const profile = (path: string) => {
  const url = `${SITE}${path}`;
  return fetchText(url).pipe(
    Effect.flatMap((html) =>
      capture(
        url,
        html,
        /<script type="application\/ld\+json">(.*?)<\/script>/su
      )
    ),
    Effect.flatMap(parseJson(url, LinkedData)),
    Effect.map(({ "@graph": graph }): Profile => {
      const organization = graph.find(
        (node) => node["@type"] === "Organization"
      );
      return {
        description: organization?.description,
        website: organization?.url,
      };
    })
  );
};

const listed = fetchText(`${SITE}/companies/`).pipe(
  Effect.map((html) => {
    const $ = load(html);
    return $("li.js-company a")
      .toArray()
      .map((link) => ({
        key: $(link).attr("href") ?? "",
        name: $(link).contents().first().text().trim(),
        status: exitIn($(link).find(".ticker-symbol").text()),
      }));
  })
);

const firm = investor("Index Ventures", SITE);

export const indexVentures: VcConnector = {
  investor: firm,
  portfolio: lookedUp(firm, listed, profile),
};
