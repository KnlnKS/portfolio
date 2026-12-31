import { JobLinks } from "@portfolio/core/domain";
import { shardPath, shardRecord } from "@portfolio/core/ids";
import type { ShardFolder } from "@portfolio/core/ids";
import { SNAPSHOT_DIRECTORY, gunzip } from "@portfolio/core/snapshot";
import type { SnapshotFile } from "@portfolio/core/snapshot";
import {
  Cache,
  Context,
  Duration,
  Effect,
  Exit,
  Layer,
  Schedule,
  Schema,
} from "effect";

export class DataError extends Schema.TaggedError<DataError>()("DataError", {
  path: Schema.String,
}) {}

export const staleTime = "1 hour";

const RETRY_AFTER = Schedule.exponential("300 millis");

export const cacheSuccess = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isSuccess(exit) ? Duration.infinity : Duration.zero;

const decoder = new TextDecoder();

const decode = <A>(schema: Schema.Codec<A, unknown>) =>
  Schema.decodeEffect(Schema.fromJsonString(schema));

type Send = (url: string, init: RequestInit) => Promise<Response>;

export const download = <A>(
  sender: Effect.Effect<Send>,
  url: string,
  read: (response: Response) => Promise<A>
) =>
  Effect.flatMap(sender, (send) =>
    Effect.tryPromise((signal) => send(url, { signal }).then(read))
  );

export const startedOr = (
  started: Map<string, Promise<Response>>,
  sender: Effect.Effect<Send>
) =>
  Effect.map(sender, (send): Send => (url, init) => {
    const response = started.get(url);
    started.delete(url);
    return response ?? send(url, init);
  });

export const dataUrl = (path: string) => `/${SNAPSHOT_DIRECTORY}/${path}`;

const bytes = (response: Response) => response.arrayBuffer();

export class Data extends Context.Service<
  Data,
  {
    readonly index: <A>(
      path: string,
      open: (buffer: ArrayBuffer) => A
    ) => Effect.Effect<A, DataError>;
    readonly read: <A>(file: SnapshotFile<A>) => Effect.Effect<A, DataError>;
    readonly links: (slug: string) => Effect.Effect<JobLinks | null, DataError>;
    readonly record: <A>(
      folder: ShardFolder,
      key: string,
      schema: Schema.Codec<A, unknown>
    ) => Effect.Effect<A | null, DataError>;
  }
>()("web/Data") {
  static readonly layer = (sender: Effect.Effect<Send>) => {
    const get = <A, B, E>(
      path: string,
      read: (response: Response) => Promise<A>,
      use: (body: A) => Effect.Effect<B, E>
    ) =>
      download(sender, dataUrl(path), read).pipe(
        Effect.flatMap(use),
        Effect.mapError(() => new DataError({ path }))
      );
    const record: Data["Service"]["record"] = (folder, key, schema) =>
      get(
        shardPath(folder, key),
        bytes,
        Effect.fnUntraced(function* readRecord(zipped) {
          const shard = decoder.decode(yield* gunzip(zipped));
          const json = shardRecord(shard, key);
          return json === undefined ? null : yield* decode(schema)(json);
        })
      );
    return Layer.effect(
      Data,
      Effect.map(
        Cache.makeWith(
          (slug: string) =>
            record("links", slug, JobLinks).pipe(
              Effect.retry({ schedule: RETRY_AFTER, times: 2 })
            ),
          {
            capacity: 256,
            timeToLive: cacheSuccess,
          }
        ),
        (links) =>
          Data.of({
            index: (path, open) =>
              get(path, bytes, (zipped) =>
                Effect.flatMap(gunzip(zipped), (buffer) =>
                  Effect.try(() => open(buffer))
                )
              ),
            read: ({ path, schema }) =>
              get(path, (response) => response.text(), decode(schema)),
            record,
            links: (slug) => Cache.get(links, slug),
          })
      )
    );
  };
}
