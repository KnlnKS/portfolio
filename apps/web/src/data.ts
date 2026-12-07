import { Context, Effect, Layer, Schema } from "effect";
import { HttpClient } from "effect/http";
import type { HttpClientResponse } from "effect/http";

export const DEV_PORT = 5173;

export class DataError extends Schema.TaggedError<DataError>()("DataError", {
  path: Schema.String,
}) {}

const gunzip = (path: string) => (bytes: ArrayBuffer) =>
  Effect.tryPromise({
    catch: () => new DataError({ path }),
    try: () =>
      new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
      ).arrayBuffer(),
  });

/** The snapshot's static files, wherever this code runs. */
export class Data extends Context.Service<
  Data,
  {
    readonly json: <A>(
      path: string,
      schema: Schema.Codec<A, unknown>
    ) => Effect.Effect<A, DataError>;
    /** The contents of a gzipped file. */
    readonly unzipped: (path: string) => Effect.Effect<ArrayBuffer, DataError>;
  }
>()("web/Data") {
  static readonly layer = (origin: string) =>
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
          client.get(`${origin}/data/${path}`).pipe(
            Effect.flatMap(read),
            Effect.mapError(() => new DataError({ path }))
          );
        return Data.of({
          json: (path, schema) =>
            get(path, (response) => response.text).pipe(
              Effect.flatMap(
                Schema.decodeEffect(Schema.fromJsonString(schema))
              ),
              Effect.mapError(() => new DataError({ path }))
            ),
          unzipped: (path) =>
            get(path, (response) => response.arrayBuffer).pipe(
              Effect.flatMap(gunzip(path))
            ),
        });
      })
    );
}
