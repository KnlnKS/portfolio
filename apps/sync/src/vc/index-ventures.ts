import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { capture, fetchText, maybe, parseJson } from "../http.ts";
import { exitIn, investor, lookedUp } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.indexventures.com";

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
        graph.find((node) => node["@type"] === "Organization")?.url
    )
  );
};

const firm = investor("Index Ventures", SITE);

export const indexVentures: VcConnector = {
  investor: firm,
  portfolio: lookedUp(firm, {
    listed: fetchText(`${SITE}/companies/`).pipe(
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
    ),
    website,
  }),
};
