import { classifyWorkplace } from "@portfolio/core/classify";
import { Effect, Schema } from "effect";

import { fetchJson, maybe, paged } from "../http.ts";
import { matches } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

// Workday rejects anything larger.
const PAGE = 20;

const List = Schema.Struct({
  jobPostings: Schema.Array(
    Schema.Struct({ externalPath: Schema.String, title: Schema.String })
  ),
  total: Schema.Number,
});

const Detail = Schema.Struct({
  jobPostingInfo: Schema.Struct({
    additionalLocations: maybe(Schema.Array(Schema.String)),
    externalUrl: Schema.String,
    jobDescription: maybe(Schema.String),
    location: maybe(Schema.String),
    remoteType: maybe(Schema.String),
    startDate: maybe(Schema.String),
    timeType: maybe(Schema.String),
  }),
});

// A board id is `<tenant>/<pod>/<site>`, e.g. `nvidia/wd5/NVIDIAExternalCareerSite`.
const endpoint = (board: string) => {
  const [tenant, pod, site] = board.split("/");
  return `https://${tenant}.${pod}.myworkdayjobs.com/wday/cxs/${tenant}/${site}`;
};

const page = (board: string, offset: number) =>
  fetchJson(`${endpoint(board)}/jobs`, List, {
    body: { appliedFacets: {}, limit: PAGE, offset, searchText: "" },
  });

export const workday: AtsConnector = {
  ats: "workday",
  find: (html) =>
    matches(
      html,
      /([a-z0-9_-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:wday\/cxs\/[^/"'\s]+\/)?(?:[a-z]{2}-[a-z]{2}\/)?([\w-]+)/giu,
      ([, tenant = "", pod = "", site = ""]) =>
        `${tenant.toLowerCase()}/${pod.toLowerCase()}/${site}`
    ).filter((board) => !board.endsWith("/wday")),
  perJob: true,
  postings: Effect.fn("workday.postings")(function* postings(board, known) {
    // Only the first page reports `total`, and an offset past the end wraps
    // around to page one, so the page count must come from there.
    const lists = yield* paged(
      (number) => page(board, number * PAGE),
      (first) => Math.ceil(first.total / PAGE)
    );
    const listed = lists.flatMap((list) => list.jobPostings);

    // Descriptions and real dates are detail-only: one request per new job.
    return yield* Effect.forEach(
      listed,
      ({ externalPath, title }) => {
        const seen = known.get(externalPath);
        return seen
          ? Effect.succeed(seen)
          : fetchJson(`${endpoint(board)}${externalPath}`, Detail).pipe(
              Effect.map(({ jobPostingInfo: info }) => ({
                department: "",
                description: info.jobDescription ?? "",
                employment: info.timeType ?? "",
                id: externalPath,
                locations: [
                  info.location ?? "",
                  ...(info.additionalLocations ?? []),
                ],
                postedAt: info.startDate ?? undefined,
                salary: null,
                title,
                url: info.externalUrl,
                workplace: classifyWorkplace(info.remoteType ?? ""),
              }))
            );
      },
      { concurrency: 6 }
    );
  }),
};
