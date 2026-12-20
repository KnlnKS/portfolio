import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { withFallback } from "../src/workday-transport.ts";
import { web } from "./support.ts";

it.effect(
  "a working profile replaces a refused one, including Retry-After, independently per host",
  () =>
    Effect.gen(function* profiles() {
      const host = "https://acme.wd1.myworkdayjobs.com";
      const first = `${host}/first`;
      const second = `${host}/second`;
      const third = `${host}/third`;
      const fourth = `${host}/fourth`;
      const other = "https://other.wd1.myworkdayjobs.com/first";
      const chrome = web(
        ({ url }) =>
          new Response(
            null,
            url === first
              ? {
                  status: 429,
                  headers: { "retry-after": "7200" },
                }
              : { status: 200 }
          )
      );
      const safari = web(
        ({ url }) => new Response(null, { status: url === third ? 403 : 200 })
      );
      const client = withFallback(chrome.client, safari.client);
      for (const url of [first, second, third, fourth, other]) {
        expect((yield* client.get(url)).status).toBe(200);
      }
      expect(chrome.asked.map(({ url }) => url)).toEqual([
        first,
        third,
        fourth,
        other,
      ]);
      expect(safari.asked.map(({ url }) => url)).toEqual([
        first,
        second,
        third,
      ]);
    })
);
