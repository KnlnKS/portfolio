import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { teamtailor } from "../src/ats/teamtailor.ts";
import { isMissing } from "../src/http.ts";
import { memory, web } from "./support.ts";

const FEED = "https://careers.acme.com/jobs.rss?per_page=1000";

const item = (remote: string, places: string) => `<item>
  <title>Engineer</title>
  <description>&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;</description>
  <pubDate>Mon, 14 Dec 2026 13:00:31 +0100</pubDate>
  <link>https://careers.acme.com/jobs/1-engineer</link>
  <remoteStatus>${remote}</remoteStatus>
  <guid>${remote}</guid>
  <tt:locations>${places}</tt:locations>
  <tt:department>Engineering</tt:department>
</item>`;

const place = (city: string, country: string) =>
  `<tt:location><tt:name>${city} Office</tt:name><tt:city>${city}</tt:city><tt:country>${country}</tt:country></tt:location>`;

const feed = (namespace: string, items: string) =>
  `<?xml version="1.0"?><rss version="2.0" xmlns:tt="${namespace}"><channel>${items}</channel></rss>`;

const read = (xml: string, detail = "") =>
  teamtailor
    .postings("careers.acme.com")
    .pipe(
      Effect.provide([
        web(({ url }) =>
          url === FEED
            ? new Response(xml)
            : new Response(detail, { status: detail ? 200 : 404 })
        ).layer,
        memory().layer,
      ])
    );

describe("teamtailor", () => {
  it.effect(
    "adds pay from the job page while retaining feed results if a page is missing",
    Effect.fnUntraced(function* salary() {
      const xml = feed("https://teamtailor.com/locations", item("hybrid", ""));
      const [job] = yield* read(
        xml,
        '<script type="application/ld+json">{"@type":"JobPosting","baseSalary":{"currency":"EUR","value":{"unitText":"YEAR","minValue":"60000","maxValue":"75000"}}}</script>'
      );
      expect(job?.pay).toMatchObject([
        { currency: "EUR", min: 60_000, max: 75_000 },
      ]);
      const [fallback] = yield* read(xml);
      expect(fallback?.pay).toEqual([]);
    })
  );
  it.effect(
    "reads a career site's feed: each job's places, department, description and workplace",
    Effect.fnUntraced(function* jobs() {
      const postings = yield* read(
        feed(
          "https://teamtailor.com/locations",
          [
            item(
              "fully",
              place("Stockholm", "Sweden") + place("Berlin", "Germany")
            ),
            item("none", place("Oslo", "Norway")),
          ].join("")
        )
      );
      expect(
        postings.map(({ department, description, locations, workplace }) => ({
          department,
          description,
          places: locations.map(({ name }) => name),
          workplace,
        }))
      ).toStrictEqual([
        {
          department: "Engineering",
          description: "<p>Build &amp; ship</p>",
          places: ["Stockholm, Sweden", "Berlin, Germany"],
          workplace: "remote",
        },
        {
          department: "Engineering",
          description: "<p>Build &amp; ship</p>",
          places: ["Oslo, Norway"],
          workplace: null,
        },
      ]);
    })
  );

  it.effect(
    "takes a jobs feed of any other system as no board",
    Effect.fnUntraced(function* other() {
      const error = yield* Effect.flip(
        read(feed("https://example.com/ns", item("none", "")))
      );
      expect(isMissing(error)).toBe(true);
    })
  );

  it("finds a career site by its jobs feed or its Teamtailor address, but not Teamtailor's own", () => {
    expect(
      teamtailor.find(
        '<link rel="alternate" type="application/rss+xml" href="https://careers.acme.com/jobs.rss"> https://beta.teamtailor.com/jobs https://gamma.na.teamtailor.com/jobs https://app.teamtailor.com/companies/x https://api.teamtailor.com/v1'
      )
    ).toStrictEqual([
      "beta.teamtailor.com",
      "gamma.na.teamtailor.com",
      "careers.acme.com",
    ]);
  });

  it("takes no jobs feed from a page that never mentions Teamtailor", () => {
    expect(
      teamtailor.find(
        '<link rel="alternate" href="https://acme.pinpointhq.com/jobs.rss">'
      )
    ).toStrictEqual([]);
  });
});
