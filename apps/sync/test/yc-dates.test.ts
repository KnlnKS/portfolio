import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Layer } from "effect";
import { HttpClient } from "effect/http";
import { TestClock } from "effect/testing";

import { SavedPostings, postingsFile } from "../src/ats/connector.ts";
import type { Posting } from "../src/ats/connector.ts";
import { Store } from "../src/store.ts";
import { dateYCBoards } from "../src/yc-dates.ts";
import { memory, refuse, web } from "./support.ts";

const PROFILE = "https://www.ycombinator.com/companies/acme/jobs";
const DATE = "2026-03-25T07:02:54Z";
const page = (props: object, datePosted?: string) =>
  new Response(
    `<div data-page="${JSON.stringify({ props }).replaceAll('"', "&quot;")}"></div><script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", datePosted })}</script>`
  );
const posting = (id: number): Posting => ({
  id: String(id),
  title: "Engineer",
  description: "Build",
  department: "",
  locations: [],
  pay: [],
  url: `${PROFILE}/${id}`,
  workplace: null,
  postedAt: 12_345,
});

describe("dateYCBoards", () => {
  it.effect(
    "keeps completed dates in the snapshot and cache when the backfill deadline expires",
    Effect.fnUntraced(function* deadline() {
      const store = memory();
      const site = web(({ url }) =>
        url === PROFILE
          ? page({
              jobPostings: [1, 2].map((id) => ({
                id,
                url: `/companies/acme/jobs/${id}`,
              })),
            })
          : page({ job: { id: 1 } }, DATE)
      );
      const client = HttpClient.transform(site.client, (response, request) =>
        request.url.endsWith("/2") ? Effect.never : response
      );
      const running = yield* dateYCBoards([
        { board: "acme", postings: [1, 2].map(posting) },
      ]).pipe(
        Effect.provide([
          store.layer,
          Layer.succeed(HttpClient.HttpClient, client),
        ]),
        Effect.forkChild
      );
      yield* TestClock.adjust("26 minutes");
      const result = yield* Fiber.join(running);
      expect(result.get("acme")?.map(({ postedAt }) => postedAt)).toStrictEqual(
        [DATE, 12_345]
      );
      const saved = yield* Effect.flatMap(Store, (cache) =>
        cache.read(postingsFile({ ats: "yc", board: "acme" }), SavedPostings)
      ).pipe(Effect.provide(store.layer));
      expect(saved?.published?.map(({ postedAt }) => postedAt)).toStrictEqual([
        DATE,
        12_345,
      ]);
    })
  );

  it.effect(
    "backfills beyond the old page limit and skips completed dates on later runs",
    Effect.fnUntraced(function* resume() {
      const store = memory();
      let postings: readonly Posting[] = Array.from({ length: 302 }, (_, i) =>
        posting(i)
      );
      const site = web(({ url }) =>
        url === PROFILE
          ? page({
              jobPostings: postings.map(({ id }) => ({
                id: Number(id),
                url: `/companies/acme/jobs/${id}`,
              })),
            })
          : page({ job: { id: Number(url.split("/").at(-1)) } }, DATE)
      );
      const read = () =>
        dateYCBoards([
          { board: "acme", postings },
          { board: "acme", postings },
        ]).pipe(Effect.provide([store.layer, site.layer]));
      const first = yield* read();
      postings = first.get("acme") ?? [];
      expect(postings.map(({ postedAt }) => postedAt)).toStrictEqual(
        Array.from({ length: 302 }, () => DATE)
      );
      expect(site.asked).toHaveLength(303);
      site.asked.length = 0;
      yield* read();
      expect(site.asked).toHaveLength(0);
    })
  );

  it.effect(
    "keeps estimates after refused, mismatched or invalid details and accepts only the matching job's date",
    Effect.fnUntraced(function* details() {
      const postings = [1, 2, 3, 4].map(posting);
      const site = web(({ url }) => {
        if (url === PROFILE) {
          return page({
            jobPostings: postings.map(({ id }) => ({
              id: Number(id),
              url: `/companies/acme/jobs/${id}`,
            })),
          });
        }
        const id = Number(url.split("/").at(-1));
        if (id === 1) {
          return refuse(429);
        }
        return page(
          { job: { id: id === 2 ? 99 : id } },
          id === 3 ? "invalid" : DATE
        );
      });
      const result = yield* dateYCBoards([{ board: "acme", postings }]).pipe(
        Effect.provide([memory().layer, site.layer])
      );
      expect(result.get("acme")?.map(({ postedAt }) => postedAt)).toStrictEqual(
        [12_345, 12_345, 12_345, DATE]
      );
    })
  );
});
