import { expect, it } from "@effect/vitest";
import { shardLine, shardPath } from "@portfolio/core/ids";
import { gzip } from "@portfolio/core/snapshot";
import { Effect, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";
import { Query } from "effect/ui";

import { GetLinks } from "../src/company.ts";
import { site } from "./support.ts";

const LINKS = { "ramp-1": "https://a.co/1" };

it.effect("asks for a company's links again when a download is lost", () =>
  Effect.gen(function* lost() {
    const files: Record<string, BodyInit> = {};
    const { asked, layer } = site(files);
    const links = yield* Effect.flatMap(GetLinks, (get) =>
      get({ slug: "ramp" })
    ).pipe(
      Effect.provide(
        Layer.merge(Query.layer(), GetLinks.layer.pipe(Layer.provide(layer)))
      ),
      Effect.forkChild
    );
    yield* TestClock.adjust("1 millis");
    expect(asked).toHaveLength(1);

    files[shardPath("links", "ramp")] = yield* gzip(
      new TextEncoder().encode(shardLine("ramp", LINKS))
    );
    yield* TestClock.adjust("1 second");
    expect(yield* Fiber.join(links)).toStrictEqual(LINKS);
  })
);
