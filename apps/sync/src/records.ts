import { CompanyStatus, DAY_MILLIS, epochDay } from "@portfolio/core/domain";
import {
  Context,
  DateTime,
  Effect,
  FileSystem,
  Layer,
  Path,
  Schema,
  SchemaTransformation,
} from "effect";

import { BoardRef } from "./ats/connector.ts";

const FILES_AT_ONCE = 64;
const KEY_ORDER = [
  "name",
  "status",
  "description",
  "investors",
  "ats",
  "board",
  "guessed",
  "searched",
  "override",
  "aliases",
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

export const Override = Schema.Struct({
  aliases: Schema.optional(Schema.Array(Schema.String)),
  board: Schema.optional(Schema.NullOr(BoardRef)),
  name: Schema.optional(Schema.String),
  status: Schema.optional(CompanyStatus),
  why: Schema.String,
});

export const CompanyRecord = Schema.Struct({
  board: Schema.optional(BoardRef),
  description: Schema.optional(Schema.String),
  guessed: Schema.optional(Schema.Literal(true)),
  investors: Schema.Array(Schema.String),
  name: Schema.String,
  override: Schema.optional(Override),
  searched: Schema.optional(IsoDay),
  status: Schema.optional(CompanyStatus),
});
export type CompanyRecord = typeof CompanyRecord.Type;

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
