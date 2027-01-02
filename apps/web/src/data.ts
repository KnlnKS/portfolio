import { shardPath, shardRecord } from "@portfolio/core/ids";
import {
  ENCODED_JOBS,
  JOB_INDEX,
  SNAPSHOT_DIRECTORY,
  gunzip,
} from "@portfolio/core/snapshot";
import type { SnapshotFile } from "@portfolio/core/snapshot";
import { Context, Duration, Effect, Exit, Layer, Schema } from "effect";

export class DataError extends Schema.TaggedError<DataError>()("DataError", {
  path: Schema.String,
}) {}

export const staleTime = "1 hour";

export const cacheSuccess = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isSuccess(exit) ? Duration.infinity : Duration.zero;

const decoder = new TextDecoder();

const decode = <A>(schema: Schema.Codec<A, unknown>) =>
  Schema.decodeEffect(Schema.fromJsonString(schema));

type Send = (url: string, init: RequestInit) => Promise<Response>;

export const download = <A>(
  sender: Effect.Effect<Send>,
  url: string,
  read: (response: Response) => A | Promise<A>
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

export const jobIndex = import.meta.env.DEV ? JOB_INDEX : ENCODED_JOBS;

export const dataUrl = (path: string) => `/${SNAPSHOT_DIRECTORY}/${path}`;

const bytes = (response: Response) => response.body ?? new Blob().stream();

export class Data extends Context.Service<
  Data,
  {
    readonly index: <A>(
      path: string,
      open: (buffer: ArrayBuffer) => A
    ) => Effect.Effect<A, DataError>;
    readonly read: <A>(file: SnapshotFile<A>) => Effect.Effect<A, DataError>;
    readonly record: <A>(
      key: string,
      schema: Schema.Codec<A, unknown>
    ) => Effect.Effect<A | null, DataError>;
  }
>()("web/Data") {
  static readonly layer = (sender: Effect.Effect<Send>) => {
    const get = <A, B, E>(
      path: string,
      read: (response: Response) => A | Promise<A>,
      use: (body: A) => Effect.Effect<B, E>
    ) =>
      download(sender, dataUrl(path), read).pipe(
        Effect.flatMap(use),
        Effect.mapError(() => new DataError({ path }))
      );
    const read: Data["Service"]["read"] = ({ path, schema }) =>
      get(path, (response) => response.text(), decode(schema));
    const record: Data["Service"]["record"] = (key, schema) =>
      get(
        shardPath(key),
        bytes,
        Effect.fnUntraced(function* readRecord(zipped) {
          const shard = decoder.decode(yield* gunzip(zipped));
          const json = shardRecord(shard, key);
          return json === undefined ? null : yield* decode(schema)(json);
        })
      );
    const index: Data["Service"]["index"] = (path, open) => {
      const decodeIndex = (buffer: ArrayBuffer) =>
        Effect.try(() => open(buffer));
      const zipped = (file: string) =>
        get(file, bytes, (stream) =>
          Effect.flatMap(gunzip(stream), decodeIndex)
        );
      return path === ENCODED_JOBS
        ? get(path, (response) => response.arrayBuffer(), decodeIndex).pipe(
            Effect.catch(() => zipped(JOB_INDEX))
          )
        : zipped(path);
    };
    return Layer.succeed(
      Data,
      Data.of({
        index,
        read,
        record,
      })
    );
  };
}
