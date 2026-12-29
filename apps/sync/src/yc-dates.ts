import { DateTime, Effect, Option, Schema, Semaphore } from "effect";
import { decodeHTML } from "entities";

import { SavedPostings, postingsFile } from "./ats/connector.ts";
import type { Posting } from "./ats/connector.ts";
import { jobPostingsIn } from "./ats/structured.ts";
import { capture, fetchStaying, parseJson } from "./http.ts";
import { Store } from "./store.ts";
import seed from "./yc-seed.json" with { type: "json" };

const YC = "https://www.ycombinator.com";
const ACCEPTS_HTML = { headers: { accept: "text/html" } };
const PAGE_DATA = /data-page="([^"]*)"/u;
const Links = Schema.Record(Schema.String, Schema.String);
const Profile = Schema.Struct({
  props: Schema.Struct({
    jobPostings: Schema.Array(
      Schema.Struct({ id: Schema.Number, url: Schema.String })
    ),
  }),
});
const Detail = Schema.Struct({
  props: Schema.Struct({ job: Schema.Struct({ id: Schema.Number }) }),
});

const propsIn = Effect.fnUntraced(function* propsIn<A>(
  url: string,
  html: string,
  schema: Schema.Codec<A, unknown>
) {
  const encoded = yield* capture(url, html, PAGE_DATA);
  return yield* parseJson(url, schema)(decodeHTML(encoded));
});

export const dateYCBoards = Effect.fn("dateYCBoards")(function* dateYCBoards(
  boards: readonly {
    readonly board: string;
    readonly postings: readonly Posting[];
  }[]
) {
  const store = yield* Store;
  const dated = new Map<string, readonly Posting[]>();
  let requests = 0;
  const pages = yield* Semaphore.make(4);
  const htmlAt = (url: string) =>
    pages.withPermits(1)(
      Effect.suspend(() => {
        requests += 1;
        return fetchStaying(url, url, ACCEPTS_HTML);
      })
    );
  const unique = [
    ...new Map(boards.map((entry) => [entry.board, entry])).values(),
  ];
  const dates = yield* Schema.decodeUnknownEffect(
    Schema.Record(
      Schema.String,
      Schema.Record(Schema.String, Schema.DateTimeUtcFromString)
    )
  )(seed);
  let imported = 0;
  for (const { board, postings } of unique) {
    const stamps = dates[board];
    if (!stamps) {
      continue;
    }
    let added = 0;
    const open = postings.map((job) => {
      const stamp = stamps[job.id];
      if (!stamp || typeof job.postedAt === "string") {
        return job;
      }
      added += 1;
      return { ...job, postedAt: DateTime.formatIso(stamp) };
    });
    if (added > 0) {
      imported += added;
      const cache = postingsFile({ ats: "yc", board });
      const saved = yield* store.read(cache, SavedPostings);
      yield* store.write(cache, { ...saved, published: open });
      dated.set(board, open);
    }
  }
  yield* Effect.logInfo(
    `Imported ${imported} YC dates on ${dated.size} boards`
  );
  const next = yield* store.read("yc-next.json", Schema.String);
  const start = Math.max(
    0,
    unique.findIndex(({ board }) => board === next)
  );
  const queue = [...unique.slice(start), ...unique.slice(0, start)];
  const checkpoint = yield* Semaphore.make(1);
  const collect = Effect.forEach(
    queue,
    Effect.fnUntraced(function* collect({ board, postings: listed }, at) {
      const postings = dated.get(board) ?? listed;
      const missing = postings.filter(
        ({ postedAt }) => typeof postedAt !== "string"
      );
      if (!missing.length) {
        return;
      }
      yield* store.write(
        "yc-next.json",
        queue[(at + 1) % queue.length]?.board ?? ""
      );
      const file = `yc-links/${encodeURIComponent(board)}.json`;
      let links = (yield* store.read(file, Links)) ?? {};
      const profile = `/companies/${board}/jobs`;
      if (missing.some(({ id }) => !links[id])) {
        const response = yield* htmlAt(YC + profile).pipe(
          Effect.flatMap((html) => propsIn(YC + profile, html, Profile)),
          Effect.option
        );
        if (Option.isNone(response)) {
          return;
        }
        links = Object.fromEntries(
          response.value.props.jobPostings
            .filter(({ url }) => url.startsWith(`${profile}/`))
            .map(({ id, url }) => [String(id), url])
        );
        yield* store.write(file, links);
      }
      const cache = postingsFile({ ats: "yc", board });
      const saved = yield* store.read(cache, SavedPostings);
      let open = postings;
      yield* Effect.forEach(
        missing,
        Effect.fnUntraced(function* date({ id }) {
          const path = links[id];
          if (!path || !path.startsWith(`${profile}/`)) {
            return;
          }
          const url = YC + path;
          const result = yield* htmlAt(url).pipe(
            Effect.flatMap((html) =>
              propsIn(url, html, Detail).pipe(
                Effect.map(({ props }) =>
                  String(props.job.id) === id
                    ? jobPostingsIn(html)[0]?.datePosted
                    : undefined
                )
              )
            ),
            Effect.orElseSucceed(() => null)
          );
          if (result && Option.isSome(DateTime.make(result))) {
            yield* checkpoint.withPermits(1)(
              Effect.gen(function* save() {
                open = open.map((posting) =>
                  posting.id === id ? { ...posting, postedAt: result } : posting
                );
                yield* store.write(cache, { ...saved, published: open });
                dated.set(board, open);
              })
            );
          }
        }),
        { concurrency: 4, discard: true }
      );
    }),
    { concurrency: 4, discard: true }
  );
  yield* collect.pipe(Effect.timeout("25 minutes"), Effect.ignore);
  yield* Effect.logInfo(
    `YC dates: ${requests} lookups, ${dated.size} boards updated`
  );
  return dated;
});
