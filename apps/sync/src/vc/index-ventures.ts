import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchText, inlined, maybe } from "../http.ts";
import { LINKED_DATA, exitIn, investor, lookedUp } from "./connector.ts";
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

const profile = (path: string) =>
  inlined(`${SITE}${path}`, LINKED_DATA, LinkedData).pipe(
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
