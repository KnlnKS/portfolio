import { DAY_MILLIS, epochDay } from "@portfolio/core/domain";
import { oneLine } from "@portfolio/core/text";
import {
  Context,
  DateTime,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Schema,
  SchemaTransformation,
} from "effect";

import { BoardRef } from "./ats/connector.ts";
import { isOnOwnSite, withSlugs } from "./companies.ts";
import type { Company } from "./companies.ts";
import { ListedStatus } from "./vc/connector.ts";

const FILES_AT_ONCE = 64;
const KEY_ORDER = [
  "name",
  "slug",
  "status",
  "fallback",
  "description",
  "describedBy",
  "investors",
  "ats",
  "board",
  "guessed",
  "searched",
  "override",
  "aliases",
  "departments",
  "why",
];

const IsoDay = Schema.String.pipe(
  Schema.check(
    Schema.isPattern(/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u)
  ),
  Schema.decodeTo(
    Schema.Int,
    SchemaTransformation.transform({
      decode: (iso: string) =>
        epochDay(DateTime.toEpochMillis(DateTime.makeUnsafe(iso))),
      encode: (day: number) =>
        DateTime.formatIsoDateUtc(DateTime.makeUnsafe(day * DAY_MILLIS)),
    })
  )
);

const unlessEmpty = <S extends Schema.Top>(schema: S, empty: S["Type"]) =>
  Schema.optionalKey(schema).pipe(
    Schema.decodeTo(
      Schema.toType(schema),
      SchemaTransformation.transformOptional({
        decode: (stored) => Option.some(Option.getOrElse(stored, () => empty)),
        encode: Option.filter((value) => value !== empty),
      })
    )
  );

export const Override = Schema.Struct({
  aliases: Schema.optional(Schema.Array(Schema.String)),
  board: Schema.optional(Schema.NullOr(BoardRef)),
  departments: Schema.optional(Schema.Array(Schema.String)),
  description: Schema.optional(Schema.String),
  fallback: Schema.optional(ListedStatus),
  name: Schema.optional(Schema.String),
  status: Schema.optional(ListedStatus),
  why: Schema.String,
});

type Override = typeof Override.Type;

export const CompanyRecord = Schema.Struct({
  board: unlessEmpty(Schema.NullOr(BoardRef), null),
  describedBy: unlessEmpty(Schema.String, ""),
  description: unlessEmpty(Schema.String, ""),
  guessed: unlessEmpty(Schema.Boolean, false),
  investors: Schema.Array(Schema.String),
  name: Schema.String,
  override: Schema.optional(Override),
  searched: unlessEmpty(Schema.NullOr(IsoDay), null),
  slug: unlessEmpty(Schema.NullOr(Schema.NonEmptyString), null),
  status: unlessEmpty(Schema.NullOr(ListedStatus), null),
});
export type CompanyRecord = typeof CompanyRecord.Type;

export type Finding = Pick<CompanyRecord, "board" | "guessed" | "searched">;

export const UNSEARCHED: Finding = {
  board: null,
  guessed: false,
  searched: null,
};

export const corrected = <
  Listed extends {
    readonly name: string;
    readonly status: ListedStatus | null;
  },
>(
  listed: Listed,
  override: Override | undefined
): Listed => ({
  ...listed,
  name: override?.name ?? listed.name,
  status: override?.status ?? listed.status ?? override?.fallback ?? null,
});

export const isSearchable = (
  company: Pick<Company, "domain" | "names" | "status">,
  override: Override | undefined
) =>
  override?.board === undefined &&
  company.status !== "inactive" &&
  (company.status !== "acquired" || isOnOwnSite(company));

export const aliasesIn = (records: ReadonlyMap<string, CompanyRecord>) =>
  new Map(
    [...records].flatMap(([domain, { override }]) =>
      (override?.aliases ?? []).map((alias) => [alias, domain] as const)
    )
  );

export const addressed = (records: ReadonlyMap<string, CompanyRecord>) =>
  withSlugs(
    [...records]
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([domain, record]) => ({
        domain,
        name: record.name,
        record,
        slug: record.slug,
      }))
  );

export const effective = ({ override, ...record }: CompanyRecord) => {
  const listed = override?.departments ?? [];
  const kept = listed.filter((name) => !name.startsWith("-"));
  const company = {
    ...corrected(record, override),
    ...(override?.description !== undefined && {
      describedBy: "",
      description: override.description,
    }),
    owns: (department: string) => {
      const name = oneLine(department);
      return (
        !listed.includes(`-${name}`) &&
        (kept.length === 0 || kept.includes(name))
      );
    },
  };
  const board = override?.board;
  return board === undefined ? company : { ...company, board, guessed: false };
};

const decodeRecord = Schema.decodeEffect(Schema.fromJsonString(CompanyRecord));
const encodeRecord = Schema.encodeSync(CompanyRecord);

export const recordText = (record: CompanyRecord) =>
  `${JSON.stringify(encodeRecord(record), KEY_ORDER, 2)}\n`;

export class Records extends Context.Service<
  Records,
  {
    readonly read: Effect.Effect<ReadonlyMap<string, CompanyRecord>>;
    readonly remove: (domain: string) => Effect.Effect<void>;
    readonly write: (
      domain: string,
      record: CompanyRecord
    ) => Effect.Effect<void>;
  }
>()("sync/Records") {
  static readonly layer = (root: string) =>
    Layer.effect(
      Records,
      Effect.gen(function* layer() {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const fileOf = (domain: string) => path.join(root, `${domain}.json`);
        const textOf = (domain: string) =>
          fs
            .readFileString(fileOf(domain))
            .pipe(Effect.orElseSucceed(() => ""));

        const read = Effect.gen(function* read() {
          const names = yield* fs
            .readDirectory(root)
            .pipe(Effect.orElseSucceed((): string[] => []));
          const domains = names
            .filter((name) => name.endsWith(".json"))
            .map((name) => name.slice(0, -".json".length));
          const records = yield* Effect.forEach(
            domains,
            (domain) =>
              textOf(domain).pipe(
                Effect.flatMap(decodeRecord),
                Effect.map((record) => [domain, record] as const),
                Effect.catch((error) =>
                  Effect.die(
                    `${fileOf(domain)} is not a company record, so the sync cannot trust any of them: ${String(error)}\nFix: correct the file by hand.`
                  )
                )
              ),
            { concurrency: FILES_AT_ONCE }
          );
          return new Map(records);
        });

        return Records.of({
          read,
          remove: (domain) =>
            fs.remove(fileOf(domain), { force: true }).pipe(Effect.orDie),
          write: (domain, record) => {
            const text = recordText(record);
            return textOf(domain).pipe(
              Effect.flatMap((current) =>
                current === text
                  ? Effect.void
                  : fs
                      .makeDirectory(root, { recursive: true })
                      .pipe(
                        Effect.andThen(fs.writeFileString(fileOf(domain), text))
                      )
              ),
              Effect.orDie
            );
          },
        });
      })
    );
}
