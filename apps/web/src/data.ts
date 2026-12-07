import { shardPath, shardRecord } from "@portfolio/core/ids";
import type { ShardKind } from "@portfolio/core/ids";
import { SNAPSHOT_DIRECTORY, gunzip } from "@portfolio/core/snapshot";
import type { SnapshotFile } from "@portfolio/core/snapshot";
import { Context, Effect, Layer, Schema } from "effect";
import { HttpClient } from "effect/http";
import type { HttpClientResponse } from "effect/http";

export class DataError extends Schema.TaggedError<DataError>()("DataError", {
  path: Schema.String,
}) {}

// The snapshot only changes when the site is redeployed.
export const staleTime = "1 hour";

const decoder = new TextDecoder();

const failed = (path: string) => () => new DataError({ path });

const parsed = <A>(
  path: string,
  schema: Schema.Codec<A, unknown>,
  json: string
) =>
  Schema.decodeEffect(Schema.fromJsonString(schema))(json).pipe(
    Effect.mapError(failed(path))
  );

/** The snapshot's static files, wherever this code runs. */
export class Data extends Context.Service<
  Data,
  {
    readonly read: <A>(file: SnapshotFile<A>) => Effect.Effect<A, DataError>;
    /** One detail record, or `null` when the snapshot no longer has it. */
    readonly record: <A>(
      kind: ShardKind,
      id: number,
      key: string,
      schema: Schema.Codec<A, unknown>
    ) => Effect.Effect<A | null, DataError>;
    /** The contents of a gzipped file. */
    readonly unzipped: (path: string) => Effect.Effect<ArrayBuffer, DataError>;
  }
>()("web/Data") {
  static readonly layer = (site: Effect.Effect<string>) =>
    Layer.effect(
      Data,
      Effect.gen(function* layer() {
        const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);
        const get = <A, E>(
          path: string,
          read: (
            response: HttpClientResponse.HttpClientResponse
          ) => Effect.Effect<A, E>
        ) =>
          site.pipe(
            Effect.flatMap((origin) =>
              client.get(`${origin}/${SNAPSHOT_DIRECTORY}/${path}`)
            ),
            Effect.flatMap(read),
            Effect.mapError(failed(path))
          );
        const unzipped = (path: string) =>
          get(path, (response) => response.arrayBuffer).pipe(
            Effect.flatMap(gunzip),
            Effect.mapError(failed(path))
          );
        return Data.of({
          read: ({ path, schema }) =>
            get(path, (response) => response.text).pipe(
              Effect.flatMap((json) => parsed(path, schema, json))
            ),
          record: (kind, id, key, schema) => {
            const path = shardPath(kind, id);
            return unzipped(path).pipe(
              Effect.flatMap((shard) => {
                const json = shardRecord(decoder.decode(shard), key);
                return json === undefined
                  ? Effect.succeed(null)
                  : parsed(path, schema, json);
              })
            );
          },
          unzipped,
        });
      })
    );
}
