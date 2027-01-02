import { Workplace } from "@portfolio/core/domain";
import { hash32 } from "@portfolio/core/ids";
import { Salary } from "@portfolio/core/salary";
import { Array as Arr, Effect, Schema } from "effect";
import type { HttpClient } from "effect/http";

import { fetchJson, isMissing } from "../http.ts";
import type { SourceError } from "../http.ts";
import { hasOpening } from "../openings.ts";
import { Store } from "../store.ts";

export const Ats = Schema.Literals([
  "greenhouse",
  "lever",
  "ashby",
  "rippling",
  "gem",
  "bamboohr",
  "dover",
  "comeet",
  "workable",
  "workday",
  "breezy",
  "smartrecruiters",
  "deel",
  "hibob",
  "jazzhr",
  "jobvite",
  "leapsome",
  "recruitee",
  "teamtailor",
  "adp",
  "hosted",
  "inhire",
  "keka",
  "manatal",
  "oracle",
  "paycor",
  "paylocity",
  "personio",
  "phenom",
  "pinpoint",
  "polymer",
  "ukg",
  "zoho",
  "careers",
  "consider",
  "listings",
  "yc",
]);
export type Ats = typeof Ats.Type;

export const BoardRef = Schema.Struct({ ats: Ats, board: Schema.String });
export type BoardRef = typeof BoardRef.Type;

export const BOARD_SLUG = String.raw`([a-z0-9][\w.-]*)`;
const DETAILS_AT_ONCE = 6;

export const Location = Schema.Struct({
  address: Schema.String,
  country: Schema.optionalKey(Schema.String),
  name: Schema.String,
});
export type Location = typeof Location.Type;

export const unaddressed = (name: string): Location => ({ address: "", name });

export const placeName = (...parts: readonly (string | undefined)[]) =>
  Arr.dedupe(parts.flatMap((part) => part || [])).join(", ");

const COUNTRY_CODE = /^[A-Z]{2}$/u;

export const locatedAt = (
  city: string | undefined,
  region: string | undefined,
  country: string | undefined
): Location => {
  const name = placeName(city, region, country);
  if (!country || !COUNTRY_CODE.test(country)) {
    return { address: name, name };
  }
  const said = city || region ? name : "";
  return { address: said, country, name: said };
};

export const Pay = Schema.Struct({
  ...Salary.fields,
  describedCurrency: Schema.optionalKey(Schema.String),
  label: Schema.optionalKey(Schema.String),
});
export type Pay = typeof Pay.Type;

export const Posting = Schema.Struct({
  casual: Schema.optional(Schema.Boolean),
  department: Schema.String,
  description: Schema.String,
  id: Schema.String,
  locations: Schema.Array(Location),
  pay: Schema.Array(Pay),
  postedAt: Schema.optional(Schema.Union([Schema.String, Schema.Number])),
  requisition: Schema.optional(Schema.String),
  row: Schema.optional(Schema.Int),
  team: Schema.optional(Schema.String),
  title: Schema.String,
  url: Schema.String,
  workplace: Schema.NullOr(Workplace),
});
export type Posting = typeof Posting.Type;

export interface Page {
  readonly html: string;
  readonly url: string;
}

export interface AtsConnector {
  readonly ats: Ats;
  readonly backup?: true;
  readonly datesJobs?: true;
  readonly readWithin?: `${number} minutes`;
  readonly find: (html: string) => readonly string[];
  readonly leads?: (html: string) => readonly string[];
  readonly vouching?: (
    board: string
  ) => Effect.Effect<string, SourceError, HttpClient.HttpClient>;
  readonly hiring?: (
    board: string
  ) => Effect.Effect<boolean, SourceError, HttpClient.HttpClient>;
  readonly postings: (
    board: string
  ) => Effect.Effect<
    readonly Posting[],
    SourceError,
    HttpClient.HttpClient | Store
  >;
}

export const SavedPostings = Schema.Struct({
  published: Schema.NullOr(Schema.Array(Posting)),
  pending: Schema.optionalKey(Schema.Array(Posting)),
});

export const postingsFile = ({ ats, board }: BoardRef) =>
  `postings/${ats}/${encodeURIComponent(board)}.json`;

export const incremental = <Item extends { readonly id: string }, R>(
  ats: Ats,
  list: (board: string) => Effect.Effect<readonly Item[], SourceError, R>,
  detail: (board: string, item: Item) => Effect.Effect<Posting, SourceError, R>,
  tolerates?: (error: SourceError) => boolean
) =>
  Effect.fn(`${ats}.postings`)(function* postings(board: string) {
    const store = yield* Store;
    const file = postingsFile({ ats, board });
    const saved = yield* store.read(file, SavedPostings);
    const read = new Map(
      (saved?.pending ?? saved?.published ?? []).map((posting) => [
        posting.id,
        posting,
      ])
    );
    const listed = (yield* list(board)).map((item) => ({
      item,
      row: hash32(JSON.stringify(item)),
    }));
    const open = () => listed.flatMap(({ item }) => read.get(item.id) ?? []);
    return yield* Effect.partition(
      listed.filter(({ item, row }) => read.get(item.id)?.row !== row),
      ({ item, row }) =>
        detail(board, item).pipe(
          Effect.map((posting) => read.set(item.id, { ...posting, row })),
          Effect.catchIf(isMissing, () =>
            Effect.sync(() => read.delete(item.id))
          )
        ),
      { concurrency: DETAILS_AT_ONCE }
    ).pipe(
      Effect.flatMap(([, failures]) => {
        const [failure] = failures;
        if (!failure) {
          return Effect.succeed(open());
        }
        if (!tolerates || !failures.every(tolerates)) {
          return Effect.fail(failure);
        }
        const jobs = open();
        return jobs.length
          ? Effect.as(
              Effect.logWarning(
                `${ats} board ${board} refused ${failures.length} details. Keeping ${jobs.length} jobs and retrying the refused pages next sync.`
              ),
              jobs
            )
          : Effect.fail(failure);
      }),
      Effect.onError(() =>
        store.write(file, {
          published: saved?.published ?? null,
          pending: open(),
        })
      ),
      Effect.tap((published) => store.write(file, { published }))
    );
  });

const Titles = Schema.Struct({
  jobs: Schema.Array(Schema.Struct({ title: Schema.String })),
});

export const hiringAt = (url: string) =>
  Effect.map(fetchJson(url, Titles), ({ jobs }) => hasOpening(jobs));

export const matches = (
  html: string,
  pattern: RegExp,
  board = (match: RegExpExecArray) => (match[1] ?? "").toLowerCase()
) => [...new Set(Array.from(html.matchAll(pattern), board))];

export const linked = (...patterns: readonly string[]) => {
  const compiled = patterns.map((pattern) => new RegExp(pattern, "giu"));
  return (html: string) => [
    ...new Set(compiled.flatMap((pattern) => matches(html, pattern))),
  ];
};

export const subdomain = (slug = String.raw`([a-z0-9][\w-]*)`) =>
  String.raw`(?<=(?<![\w.-])${slug})`;

export const companiesAt = (host: string, slug?: string) =>
  linked(String.raw`${subdomain(slug)}\.${host}\b`);
