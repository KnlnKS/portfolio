import type { Workplace } from "@portfolio/core/domain";
import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { decodeFrom, fetchText, missing } from "../http.ts";
import { incremental, companiesAt, locatedAt, matches } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { jobPostingsIn, stated } from "./structured.ts";

const FEED_NAMESPACE = "https://teamtailor.com/locations";
const MOST_JOBS = 1000;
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

const hosted = companiesAt(
  String.raw`teamtailor\.com`,
  String.raw`([a-z0-9][\w-]*(?:\.na)?)`
);

export const teamtailor: AtsConnector = {
  ats: "teamtailor",
  find: (html) => [
    ...hosted(html)
      .filter((company) => !NOT_COMPANIES.has(company))
      .map((company) => `${company}.teamtailor.com`),
    ...(html.includes("teamtailor")
      ? matches(html, /https:\/\/([a-z0-9][\w.-]*)\/jobs\.rss\b/giu)
      : []),
  ],
  readWithin: "5 minutes",
  postings: incremental(
    "teamtailor",
    Effect.fnUntraced(function* list(board: string) {
      const url = `https://${board}/jobs.rss?per_page=${MOST_JOBS}`;
      const xml = yield* fetchText(url);
      if (!xml.includes(FEED_NAMESPACE)) {
        return yield* missing(url, "Nothing here: it is no Teamtailor feed");
      }
      return yield* decodeFrom(url, Feed)(itemsIn(xml));
    }),
    Effect.fnUntraced(function* detail(board, item) {
      const pay = item.url.startsWith(`https://${board}/jobs/`)
        ? yield* fetchText(item.url).pipe(
            Effect.match({
              onFailure: () => [],
              onSuccess: (html) => stated(jobPostingsIn(html)[0] ?? {}).pay,
            })
          )
        : [];
      return {
        department: item.department,
        description: item.description,
        id: item.id,
        locations: item.locations.map(({ city, country }) =>
          locatedAt(city, undefined, country)
        ),
        pay,
        postedAt: item.postedAt,
        title: item.title,
        url: item.url,
        workplace: WORKPLACES[item.remote] ?? null,
      };
    })
  ),
};
