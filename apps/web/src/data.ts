import { shardPath, shardRecord } from "@portfolio/core/ids";
import { SNAPSHOT_DIRECTORY, gunzip } from "@portfolio/core/snapshot";
import type { SnapshotFile } from "@portfolio/core/snapshot";
import { Context, Effect, Layer, Schema } from "effect";

export class DataError extends Schema.TaggedError<DataError>()("DataError", {
  path: Schema.String,
}) {}

export const staleTime = "1 hour";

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

const bytes = (response: Response) => response.arrayBuffer();

export class Data extends Context.Service<
  Data,
  {
    readonly read: <A>(file: SnapshotFile<A>) => Effect.Effect<A, DataError>;
    readonly record: <A>(
      key: string,
      schema: Schema.Codec<A, unknown>
    ) => Effect.Effect<A | null, DataError>;
    readonly unzipped: (path: string) => Effect.Effect<ArrayBuffer, DataError>;
  }
>()("web/Data") {
  static readonly layer = (sender: Effect.Effect<Send>) => {
    const get = <A, B, E>(
      path: string,
      read: (response: Response) => Promise<A>,
      use: (body: A) => Effect.Effect<B, E>
    ) =>
      download(sender, `/${SNAPSHOT_DIRECTORY}/${path}`, read).pipe(
        Effect.flatMap(use),
        Effect.mapError(() => new DataError({ path }))
      );
    return Layer.succeed(
      Data,
      Data.of({
        read: ({ path, schema }) =>
          get(path, (response) => response.text(), decode(schema)),
        record: (key, schema) =>
          get(
            shardPath(key),
            bytes,
            Effect.fnUntraced(function* record(zipped) {
              const shard = decoder.decode(yield* gunzip(zipped));
              const json = shardRecord(shard, key);
              return json === undefined ? null : yield* decode(schema)(json);
            })
          ),
        unzipped: (path) => get(path, bytes, gunzip),
      })
    );
  };
}
