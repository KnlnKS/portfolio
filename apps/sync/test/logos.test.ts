import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer, Path } from "effect";
import sharp from "sharp";

import { HAND_DRAWN, LOGO_SIZE, logosOf } from "../src/logos.ts";
import { Store } from "../src/store.ts";
import { memory, refuse, web } from "./support.ts";

const square = (size: number) =>
  Effect.promise(() =>
    sharp({
      create: { background: "#002fa7", channels: 4, height: size, width: size },
    })
      .png()
      .toBuffer()
  );

describe("logos", () => {
  it.effect(
    "keep a WebP of at most 64px for each icon Google has, under www where the bare domain has none, none for a domain it has no icon for, and a hand-drawn logo without asking Google, then reuse them and ask again only for the one it had none for",
    () =>
      Effect.gen(function* logos() {
        const icon = yield* square(200);
        const google = web(({ url }) =>
          url.includes("domain=ramp.com&") ||
          url.includes("domain=www.paloaltonetworks.com&")
            ? new Response(Uint8Array.from(icon))
            : refuse(404)
        );
        const run = logosOf([
          "ramp.com",
          "paloaltonetworks.com",
          "gone.example",
          "conviction.com",
        ]).pipe(
          Effect.provide(
            Layer.mergeAll(google.layer, memory().layer, NodeServices.layer)
          )
        );
        const first = yield* run;
        const meta = yield* Effect.promise(() =>
          sharp(first.get("ramp.com")).metadata()
        );

        expect([...first.keys()]).toStrictEqual([
          "ramp.com",
          "paloaltonetworks.com",
          "conviction.com",
        ]);
        expect([meta.format, meta.width, meta.height]).toStrictEqual([
          "webp",
          64,
          64,
        ]);
        expect(google.asked).toHaveLength(5);
        expect(yield* run).toStrictEqual(first);
        expect(google.asked.slice(5).map(({ url }) => url)).toStrictEqual([
          expect.stringContaining("domain=gone.example&"),
          expect.stringContaining("domain=www.gone.example&"),
        ]);
      })
  );

  it.effect("ask Google again for a cached logo that is not a WebP", () =>
    Effect.gen(function* stale() {
      const icon = yield* square(64);
      const google = web(() => new Response(Uint8Array.from(icon)));
      const store = memory();
      yield* Effect.provide(
        Effect.flatMap(Store, ({ write }) =>
          write("remembered/favicons.json", {
            "ramp.com": { read: 0, value: icon.toString("base64") },
          })
        ),
        store.layer
      );
      const logos = yield* logosOf(["ramp.com"]).pipe(
        Effect.provide(
          Layer.mergeAll(google.layer, store.layer, NodeServices.layer)
        )
      );

      expect(google.asked).toHaveLength(1);
      expect(logos.get("ramp.com")?.subarray(8, 12)).toStrictEqual(
        new TextEncoder().encode("WEBP")
      );
    })
  );

  it.effect(
    "keep every hand-drawn logo as the WebP the site serves, at most 64px",
    () =>
      Effect.gen(function* handDrawn() {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const folder = yield* path.fromFileUrl(HAND_DRAWN);
        const files = yield* fs.readDirectory(folder);
        const shapes = yield* Effect.forEach(files, (file) =>
          fs.readFile(path.join(folder, file)).pipe(
            Effect.flatMap((bytes) =>
              Effect.promise(() => sharp(bytes).metadata())
            ),
            Effect.map(({ format, height, width }) => ({
              file,
              format,
              fits: Math.max(width, height) <= LOGO_SIZE,
            }))
          )
        );

        expect(
          shapes.filter(
            ({ file, format, fits }) =>
              !file.endsWith(".webp") || format !== "webp" || !fits
          )
        ).toStrictEqual([]);
      }).pipe(Effect.provide(NodeServices.layer))
  );
});
