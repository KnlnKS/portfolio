import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";

import { SYNC_WORKFLOW, dispatchSync } from "../src/dispatch.ts";

const github = (status: number) => {
  const asked: HttpClientRequest.HttpClientRequest[] = [];
  const client = HttpClient.make((request) =>
    Effect.sync(() => {
      asked.push(request);
      return HttpClientResponse.fromWeb(
        request,
        new Response(null, { status })
      );
    })
  );
  return {
    asked,
    layer: Layer.succeed(HttpClient.HttpClient, client),
  };
};

describe("dispatchSync", () => {
  it.effect("asks GitHub to run the sync on main as the token's owner", () =>
    Effect.gen(function* asked() {
      const accepted = github(204);
      yield* dispatchSync("token").pipe(Effect.provide(accepted.layer));
      const [request] = accepted.asked;
      expect([request?.method, request?.url]).toStrictEqual([
        "POST",
        SYNC_WORKFLOW,
      ]);
      expect(request?.headers.authorization).toBe("Bearer token");
      expect(
        request?.body._tag === "Uint8Array" &&
          new TextDecoder().decode(request.body.body)
      ).toBe('{"ref":"main"}');
    })
  );

  it.effect("fails when GitHub refuses, so the cron run is marked failed", () =>
    Effect.gen(function* refused() {
      const exit = yield* dispatchSync("expired").pipe(
        Effect.provide(github(401).layer),
        Effect.exit
      );
      expect(Exit.isFailure(exit)).toBe(true);
    })
  );
});
