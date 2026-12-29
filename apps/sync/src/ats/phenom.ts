import { classifyWorkplace } from "@portfolio/core/workplace";
import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { FORBIDDEN, broken, fetchText, inlined, maybe } from "../http.ts";
import { incremental, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const Detail = Schema.Struct({
  jobDetail: Schema.Struct({
    data: Schema.Struct({
      job: Schema.Struct({
        RemoteType: maybe(Schema.String),
        category: maybe(Schema.String),
        description: Schema.String,
        location: maybe(Schema.String),
        multi_location: maybe(
          Schema.Array(Schema.Struct({ location: Schema.String }))
        ),
        postedDate: maybe(Schema.String),
        title: Schema.NonEmptyString,
        type: maybe(Schema.String),
      }),
    }),
  }),
});

const mapAt = Effect.fnUntraced(function* mapAt(url: string) {
  const xml = yield* fetchText(url);
  const $ = load(xml, { xml: true });
  return $("loc")
    .toArray()
    .map((node) => ({
      id: $(node).text().trim(),
      updated: $(node).siblings("lastmod").text(),
    }));
});

const jobsOn = Effect.fnUntraced(function* jobsOn(board: string) {
  const index = `${board}/sitemap.xml`;
  const maps = (yield* mapAt(index)).filter(
    ({ id }) => id.startsWith(`${board}/sitemap`) && id.endsWith(".xml")
  );
  const pages = yield* Effect.forEach(maps, ({ id }) => mapAt(id), {
    concurrency: 4,
  });
  const jobs = pages.flat().filter(({ id }) => id.startsWith(`${board}/job/`));
  if (!jobs.length) {
    return yield* broken(index, "No job links in the careers sitemaps");
  }
  return [...new Map(jobs.map((job) => [job.id, job])).values()];
});

export const phenom: AtsConnector = {
  ats: "phenom",
  readWithin: "12 minutes",
  find: () => [],
  postings: incremental(
    "phenom",
    jobsOn,
    Effect.fnUntraced(function* detail(_board, { id }) {
      const {
        jobDetail: {
          data: { job },
        },
      } = yield* inlined(id, /phApp\.ddo = (\{.*?\}); phApp\./u, Detail);
      const locations = job.multi_location?.map(({ location }) => location);
      return {
        casual: job.type === "Part time" || job.type === "Contract",
        department: job.category ?? "",
        description: job.description,
        id,
        locations: (locations?.length ? locations : [job.location ?? ""]).map(
          unaddressed
        ),
        pay: [],
        postedAt: job.postedDate,
        title: job.title,
        url: id,
        workplace: classifyWorkplace(job.RemoteType ?? ""),
      };
    }),
    ({ status }) => status === FORBIDDEN
  ),
};
