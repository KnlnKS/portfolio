import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { Data } from "../src/data.ts";

const ORIGIN = "https://site.example";

export const site = (files: Readonly<Record<string, BodyInit>>) => {
  const asked: string[] = [];
  const client = HttpClient.make((request, url) =>
    Effect.sync(() => {
      const path = url.href.replace(`${ORIGIN}/data/`, "");
      const file = files[path];
      asked.push(path);
      return HttpClientResponse.fromWeb(
        request,
        file === undefined
          ? new Response(null, { status: 404 })
          : new Response(file)
      );
    })
  );
  return {
    asked,
    layer: Data.layer(Effect.succeed(ORIGIN)).pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, client))
    ),
  };
};
