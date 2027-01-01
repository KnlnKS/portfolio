import { expect, it } from "@effect/vitest";
import { linksOf } from "@portfolio/core/snapshot";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest } from "effect/http";

import { Posting } from "../src/posting.ts";
import { site } from "./support.ts";

it.effect(
  "opens the exact posting and falls back to its employer when the ad is gone",
  () =>
    Effect.gen(function* redirect() {
      const slug = "acme-tech";
      const file = linksOf(slug).path;
      const served = site({
        [file]: JSON.stringify({
          "acme-tech-1": {
            url: "https://jobs.example/old",
            requisition: "acme-tech:1",
          },
          "acme-tech-1.2": {
            url: "https://jobs.example/new",
            requisition: "acme-tech:2",
          },
          "acme-tech-3": {
            url: "ftp://jobs.example/old",
            requisition: "acme-tech:3",
          },
        }),
      });
      const handle = yield* HttpRouter.toHttpEffect(
        Posting.pipe(Layer.provide(served.layer))
      );
      const open = (key: string) =>
        Effect.provideService(
          handle,
          HttpServerRequest.HttpServerRequest,
          HttpServerRequest.fromWeb(new Request(`https://site.test/go/${key}`))
        );
      const ad = yield* open("acme-tech-1.2");
      expect(ad.status).toBe(302);
      expect(ad.headers.location).toBe("https://jobs.example/new");
      for (const key of ["acme-tech-2", "acme-tech-3"]) {
        expect((yield* open(key)).headers.location).toBe(
          "/companies/acme-tech"
        );
      }
      expect((yield* open("invalid")).status).toBe(404);
      expect(served.asked).toStrictEqual([file, file, file]);
    })
);
