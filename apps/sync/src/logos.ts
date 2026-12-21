import { Effect, FileSystem, Path, Schema } from "effect";
import { constUndefined } from "effect/Function";
import sharp from "sharp";
import type { Sharp, WebpOptions } from "sharp";

import { fetchBytes, isMissing } from "./http.ts";
import { remembered } from "./store.ts";

export const LOGO_SIZE = 64;
const ICONS_AT_ONCE = 16;
const REREAD_AFTER_DAYS = 30;

const ascii = (bytes: Uint8Array, from: number) =>
  String.fromCodePoint(...bytes.subarray(from, from + 4));

const Webp = Schema.Uint8ArrayFromBase64.check(
  Schema.makeFilter(
    (bytes) =>
      (ascii(bytes, 0) === "RIFF" && ascii(bytes, 8) === "WEBP") ||
      "is not a WebP"
  )
);

const encoded = (icon: Sharp, options: WebpOptions) =>
  Effect.tryPromise(() =>
    icon
      .clone()
      .webp({ effort: 6, ...options })
      .toBuffer()
  );

const webp = (bytes: ArrayBuffer | Uint8Array) => {
  const icon = sharp(bytes).resize(LOGO_SIZE, LOGO_SIZE, {
    fit: "inside",
    withoutEnlargement: true,
  });
  return Effect.all([
    encoded(icon, { quality: 80 }),
    encoded(icon, { lossless: true }),
  ]).pipe(
    Effect.map(([lossy, lossless]) =>
      Uint8Array.from(lossy.length < lossless.length ? lossy : lossless)
    )
  );
};

const iconOf = (host: string) =>
  fetchBytes(
    `https://www.google.com/s2/favicons?domain=${host}&sz=${LOGO_SIZE}`
  ).pipe(
    Effect.flatMap((bytes) => Effect.orElseSucceed(webp(bytes), constUndefined))
  );

const fromGoogle = (domain: string) =>
  iconOf(domain).pipe(
    Effect.catchIf(isMissing, () => iconOf(`www.${domain}`)),
    Effect.catchIf(isMissing, () => Effect.undefined)
  );

export const HAND_DRAWN = new URL("../logos", import.meta.url);

const drawnByHand = Effect.gen(function* drawnByHand() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = yield* path.fromFileUrl(HAND_DRAWN);
  const drawn = yield* Effect.forEach(yield* fs.readDirectory(folder), (file) =>
    Effect.map(
      fs.readFile(path.join(folder, file)),
      (bytes) => [path.basename(file, ".webp"), bytes] as const
    )
  );
  return new Map(drawn);
}).pipe(Effect.orDie);

export const logosOf = Effect.fn("logosOf")(function* logosOf(
  domains: readonly string[]
) {
  const byHand = yield* drawnByHand;
  const fromIcons = yield* remembered(
    "icons",
    domains.filter((domain) => !byHand.has(domain)),
    Webp,
    fromGoogle,
    { concurrency: ICONS_AT_ONCE, keepFor: REREAD_AFTER_DAYS }
  );
  return new Map(
    domains.flatMap((domain) => {
      const bytes = byHand.get(domain) ?? fromIcons.get(domain);
      return bytes ? [[domain, bytes] as const] : [];
    })
  );
});
