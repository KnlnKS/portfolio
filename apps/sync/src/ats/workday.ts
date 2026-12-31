import { classifyWorkplace } from "@portfolio/core/workplace";
import { Clock, Effect, Schema } from "effect";

import {
  OnLastAnswer,
  broken,
  fetchJson,
  isMissing,
  maybe,
  sourceFailure,
  usingLast,
} from "../http.ts";
import type { SourceError } from "../http.ts";
import { Store } from "../store.ts";
import { isMaintenance } from "../workday-client.ts";
import { Posting, postingsFile, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { Listed, workdaySearch } from "./workday-search.ts";

const LOCALE = String.raw`(?:[a-z]{2}-[a-z]{2}/)?`;
const TENANT = String.raw`([\w-]+)\.(wd\d+\.myworkdayjobs\.com)/${LOCALE}`;
const SHARED = String.raw`(wd\d+\.myworkdaysite\.com)/${LOCALE}recruiting/([\w-]+)/`;
const SITE = String.raw`(?!wday\b|job\b|[a-z]{2}-[a-z]{2}\b)([\w-]+)(?![\w.-])`;
const BOARD = new RegExp(
  String.raw`(?<![\w.-])(?:${TENANT}|${SHARED})${SITE}`,
  "giu"
);
const BATCH_SIZE = 100;

const boardsIn = (html: string) => {
  if (!/\.myworkday/iu.test(html)) {
    return [];
  }
  const boards = new Map<string, { board: string; api: string }>();
  for (const [, tenant, region, shared, company, site] of html.matchAll(
    BOARD
  )) {
    const host = (shared ?? `${tenant}.${region}`).toLowerCase();
    const board = shared
      ? `${host}/recruiting/${company}/${site}`
      : `${host}/${site}`;
    boards.set(board.toLowerCase(), {
      board,
      api: `https://${host}/wday/cxs/${tenant === "osv-chegg" ? "osv_chegg" : (tenant ?? company)}/${site}`,
    });
  }
  return [...boards.values()];
};

const Detail = Schema.Struct({
  jobPostingInfo: Schema.Struct({
    jobDescription: Schema.String,
    jobReqId: maybe(Schema.NonEmptyString),
    country: maybe(Schema.Struct({ alpha2Code: maybe(Schema.String) })),
    location: maybe(Schema.String),
    additionalLocations: maybe(Schema.Array(Schema.String)),
    startDate: maybe(Schema.String),
    remoteType: maybe(Schema.String),
  }),
});

const listedRequisition = ({
  externalPath,
  bulletFields,
}: typeof Listed.Type) => {
  const path = externalPath.replace(/-\d+$/u, "");
  return bulletFields?.find(
    (id) => id && (externalPath.endsWith(`_${id}`) || path.endsWith(`_${id}`))
  );
};

const Saved = Schema.Struct({
  published: Schema.Array(Posting),
  excluded: Schema.optionalKey(Schema.Array(Posting)),
  pending: Schema.Array(Posting),
  queue: Schema.optionalKey(Schema.Array(Listed)),
});

const open = Effect.fn("workday.open")(function* open(address: string) {
  const link = URL.parse(
    /^https:\/\//iu.test(address) ? address : `https://${address}`
  );
  const [site] = link ? boardsIn(link.host + link.pathname) : [];
  if (!link || !site?.board.startsWith(`${link.host}/`)) {
    return yield* broken(address, "Invalid Workday board");
  }
  const { api, board } = site;
  const detail = Effect.fn("workday.detail")(function* detail({
    externalPath: id,
    title,
  }: typeof Listed.Type) {
    const url = `https://${board}${id}`;
    const endpoint = `${api}${id}`;
    const { jobPostingInfo: job } = yield* fetchJson(endpoint, Detail);
    const country = job.country?.alpha2Code ?? "";
    return {
      department: "",
      description: job.jobDescription,
      id,
      locations: [
        { ...unaddressed(job.location ?? ""), country },
        ...(job.additionalLocations ?? [])
          .filter((name) => name !== job.location)
          .map(unaddressed),
      ],
      pay: [],
      postedAt: job.startDate,
      ...(job.jobReqId && { requisition: job.jobReqId }),
      title,
      url,
      workplace: classifyWorkplace(job.remoteType ?? ""),
    } satisfies Posting;
  });
  return { ...workdaySearch(`${api}/jobs`), board, detail };
});

const refresh = Effect.fn("workday.refresh")(function* refresh(
  address: string,
  mode: "sync" | "backfill"
) {
  const { board, first, list, detail } = yield* open(address);
  const store = yield* Store;
  const file = postingsFile({ ats: "workday", board });
  const saved = yield* store.read(file, Saved);
  const { published = [], excluded = [] } = saved ?? {};
  const complete = new Map(
    [...published, ...excluded].map((job) => [job.id, job])
  );
  const pending = new Map(saved?.pending.map((job) => [job.id, job]));
  const lookup = (id: string) => pending.get(id) ?? complete.get(id);
  const missing = ({ externalPath, title }: typeof Listed.Type) => {
    const last = lookup(externalPath);
    return last?.title !== title || last.locations[0]?.country === undefined;
  };
  let queue = saved?.queue ?? [];
  const checkpoint = (remaining: typeof queue) =>
    store.write(file, {
      published,
      excluded,
      pending: [...pending.values()],
      queue: remaining,
    });
  const publish = Effect.fnUntraced(function* publish(jobs: typeof queue) {
    const openJobs: Posting[] = [];
    const blank: Posting[] = [];
    for (const listed of jobs) {
      const { externalPath } = listed;
      let job = lookup(externalPath);
      if (!job) {
        return yield* broken(
          board,
          `Missing Workday detail for ${externalPath}`
        );
      }
      const requisition = !job.requisition && listedRequisition(listed);
      if (requisition) {
        job = { ...job, requisition };
        pending.set(externalPath, job);
      }
      (job.description.trim() ? openJobs : blank).push(job);
    }
    if (
      pending.size ||
      saved?.queue?.length ||
      published.length !== openJobs.length ||
      excluded.length !== blank.length
    ) {
      yield* store.write(file, {
        published: openJobs,
        excluded: blank,
        pending: [],
      });
    }
    return openJobs;
  });
  const fetchDetail = Effect.fnUntraced(function* fetchDetail(
    job: typeof Listed.Type
  ) {
    const posting = yield* detail(job);
    pending.set(posting.id, posting);
  });
  const read = Effect.gen(function* read() {
    if (
      mode === "sync" &&
      (queue.length <= BATCH_SIZE || !(yield* first).total)
    ) {
      queue = [];
    }
    while (true) {
      const listing = queue.length ? undefined : yield* list;
      if (listing) {
        queue = listing.filter(missing);
      }
      const [, [failure]] = yield* Effect.partition(
        queue.slice(0, BATCH_SIZE),
        fetchDetail,
        { concurrency: 4 }
      );
      if (failure) {
        if (!isMissing(failure)) {
          return yield* failure;
        }
        queue = [];
        if (listing) {
          return yield* broken(failure.url, failure);
        }
        continue;
      }
      queue = queue.slice(BATCH_SIZE);
      if (queue.length) {
        yield* checkpoint(queue);
        yield* Effect.logInfo(
          board,
          `${queue.length} details left before rechecking listings`
        );
      } else if (listing) {
        return yield* publish(listing);
      }
    }
  });
  const save = () =>
    pending.size || queue.length || saved?.queue?.length
      ? checkpoint(queue.filter(missing))
      : Effect.void;
  if (mode === "backfill") {
    return yield* read.pipe(Effect.onError(save));
  }
  return yield* read.pipe(
    Effect.onError(save),
    Effect.catchIf(
      (error) => !isMissing(error) && published.length > 0,
      Effect.fnUntraced(function* keepLast(error: SourceError) {
        const last = usingLast(
          published,
          `${board} ${sourceFailure(error)}. Keeping its last complete board`
        );
        return yield* isMaintenance(yield* Clock.currentTimeMillis)
          ? Effect.provideService(last, OnLastAnswer, Effect.void)
          : last;
      })
    )
  );
});

export const backfillWorkday = (board: string) => refresh(board, "backfill");

export const workday: AtsConnector = {
  ats: "workday",
  readWithin: "12 minutes",
  find: (html) => boardsIn(html).map(({ board }) => board),
  hiring: Effect.fnUntraced(function* hiring(board) {
    const { first } = yield* open(board);
    const { total } = yield* first;
    return total > 0;
  }),
  postings: (board) => refresh(board, "sync"),
};
