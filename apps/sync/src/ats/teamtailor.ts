import type { Workplace } from "@portfolio/core/domain";
import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { decodeFrom, fetchText, missing } from "../http.ts";
import { locatedAt, matches } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const FEED_NAMESPACE = "https://teamtailor.com/locations";
const NOT_COMPANIES = new Set(["api", "app", "assets", "career", "tt", "www"]);
const WORKPLACES: Readonly<Record<string, Workplace>> = {
  fully: "remote",
  hybrid: "hybrid",
  onsite: "onsite",
};

const Feed = Schema.Array(
  Schema.Struct({
    department: Schema.String,
    description: Schema.String,
    id: Schema.NonEmptyString,
    locations: Schema.Array(
      Schema.Struct({ city: Schema.String, country: Schema.String })
    ),
    postedAt: Schema.String,
    remote: Schema.String,
    title: Schema.NonEmptyString,
    url: Schema.NonEmptyString,
  })
);

const itemsIn = (xml: string) => {
  const $ = load(xml, { xml: true });
  return $("item")
    .toArray()
    .map((item) => {
      const field = (name: string) => $(item).children(name).first().text();
      return {
        department: field("tt\\:department"),
        description: field("description"),
        id: field("guid"),
        locations: $(item)
          .find("tt\\:location")
          .toArray()
          .map((place) => ({
            city: $(place).children("tt\\:city").text(),
            country: $(place).children("tt\\:country").text(),
          })),
        postedAt: field("pubDate"),
        remote: field("remoteStatus"),
        title: field("title"),
        url: field("link"),
      };
    });
};

const read = (url: string) =>
  fetchText(url).pipe(
    Effect.flatMap((xml) =>
      xml.includes(FEED_NAMESPACE)
        ? decodeFrom(url, Feed)(itemsIn(xml))
        : Effect.fail(missing(url, "Nothing here: it is no Teamtailor feed"))
    )
  );

export const teamtailor: AtsConnector = {
  ats: "teamtailor",
  find: (html) => [
    ...matches(
      html,
      /(?<![\w.-])([a-z0-9][\w-]*(?:\.na)?)\.teamtailor\.com\b/giu
    )
      .filter((company) => !NOT_COMPANIES.has(company))
      .map((company) => `${company}.teamtailor.com`),
    ...(html.includes("teamtailor")
      ? matches(html, /https:\/\/([a-z0-9][\w.-]*)\/jobs\.rss\b/giu)
      : []),
  ],
  postings: (board) =>
    read(`https://${board}/jobs.rss`).pipe(
      Effect.map((items) =>
        items.map((item) => ({
          department: item.department,
          description: item.description,
          id: item.id,
          locations: item.locations.map(({ city, country }) =>
            locatedAt(city, country)
          ),
          pay: [],
          postedAt: item.postedAt,
          title: item.title,
          url: item.url,
          workplace: WORKPLACES[item.remote] ?? null,
        }))
      )
    ),
};
