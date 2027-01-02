import { CompanyStatus, epochDay } from "@portfolio/core/domain";
import { hash32 } from "@portfolio/core/ids";
import { Clock, Effect, FileSystem, Schema } from "effect";

import type { BoardRef, Posting } from "./ats/connector.ts";
import { COMPANIES_AT_ONCE, Reading } from "./board.ts";
import { Answer, openBoards } from "./last-read.ts";
import { Prepared, prepare } from "./normalize.ts";
import { isOpening } from "./openings.ts";
import { Records, addressed, effective } from "./records.ts";
import { investors } from "./vc/registry.ts";
import { workdayReader } from "./workday-client.ts";
import { dateYCBoards } from "./yc-dates.ts";

const FEEDS = ["one", "two", "three", "four", "five"] as const;
export const READERS = [...FEEDS, "workday", "wd5", "other"] as const;
type Reader = (typeof READERS)[number];

const readerFor = ({ ats, board }: BoardRef): Reader => {
  if (
    ats === "greenhouse" ||
    ats === "ashby" ||
    ats === "lever" ||
    ats === "dover"
  ) {
    return FEEDS[hash32(board) % FEEDS.length] ?? FEEDS[0];
  }
  return ats === "workday" ? workdayReader(board) : "other";
};

const isListed = Schema.is(CompanyStatus);
export const selection = Effect.fn("selection")(function* selection(
  only: readonly string[] = [],
  limit?: number
) {
  const selected = investors
    .map(({ investor }) => investor)
    .filter(({ slug }) => only.length === 0 || only.includes(slug));
  const slugs = new Set(selected.map(({ slug }) => slug));
  const companies = addressed(yield* (yield* Records).read)
    .filter(({ record }) => !record.override?.excluded)
    .flatMap(({ domain, record, slug }) => {
      const { status, ...company } = effective(record);
      return isListed(status) && company.investors.some((id) => slugs.has(id))
        ? [{ ...company, domain, slug, status }]
        : [];
    })
    .slice(0, limit)
    .flatMap(({ board, ...company }) => (board ? [{ board, ...company }] : []));
  return { companies, selected };
});

export type Company = Effect.Success<
  ReturnType<typeof selection>
>["companies"][number];
export const Batch = Schema.Struct({
  asked: Schema.Array(Answer),
  jobs: Schema.Record(Schema.String, Schema.Array(Prepared)),
});
export type Batch = typeof Batch.Type;

export const readCompanies = Effect.fn("readCompanies")(function* readCompanies(
  companies: readonly Company[]
) {
  const millis = yield* Clock.currentTimeMillis;
  const boards = yield* openBoards(epochDay(millis));
  const bySystem = Map.groupBy(companies, ({ board }) => board.ats);
  const index = (owners: readonly Company[], postings: readonly Posting[]) =>
    owners.map(
      ({ domain, owns, place }) =>
        [
          domain,
          prepare(
            postings.filter(
              ({ department, title }) =>
                owns(department, title) && isOpening(title)
            ),
            millis,
            place
          ),
        ] as const
    );
  const batches = yield* Effect.forEach(
    bySystem,
    Effect.fnUntraced(function* system([ats, group]) {
      const shared = Map.groupBy(group, ({ board }) => board.board);
      const rows = yield* Effect.forEach(
        shared,
        Effect.fnUntraced(function* read([board, owners]) {
          const postings = yield* boards.read(owners[0]?.name ?? board, {
            ats,
            board,
          });
          return ats === "yc"
            ? { board, owners, postings }
            : index(owners, postings);
        }),
        { concurrency: COMPANIES_AT_ONCE }
      ).pipe(Effect.provide(Reading.layer, { local: true }));
      yield* Effect.logInfo(`${ats}: ${shared.size} boards`);
      const yc = rows.filter((row) => "postings" in row);
      const dated = yc.length
        ? yield* dateYCBoards(yc)
        : new Map<string, readonly Posting[]>();
      return rows.flatMap((row) =>
        "postings" in row
          ? index(row.owners, dated.get(row.board) ?? row.postings)
          : row
      );
    }),
    { concurrency: "unbounded" }
  );
  yield* boards.save;
  return {
    asked: boards.asked,
    jobs: Object.fromEntries(batches.flat()),
  } satisfies Batch;
});

const fileOf = (reader: Reader) => `boards-${reader}.json`;

export const readBatch = Effect.fn("readBatch")(function* readBatch(
  reader: Reader
) {
  const { companies } = yield* selection();
  const batch = yield* readCompanies(
    companies.filter(({ board }) => readerFor(board) === reader)
  );
  yield* (yield* FileSystem.FileSystem).writeFileString(
    fileOf(reader),
    JSON.stringify(batch)
  );
});

export const loadBatches = Effect.gen(function* loadBatches() {
  const fs = yield* FileSystem.FileSystem;
  return yield* Effect.forEach(
    READERS,
    (reader) =>
      fs
        .readFileString(fileOf(reader))
        .pipe(
          Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(Batch)))
        ),
    { concurrency: "unbounded" }
  );
});
