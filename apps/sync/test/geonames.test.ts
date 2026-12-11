import { describe, expect, it } from "@effect/vitest";
import { piped } from "@portfolio/core/snapshot";
import { Effect } from "effect";

import { CITIES, COUNTRIES, REGIONS, geography } from "../src/geonames.ts";
import { refuse, web } from "./support.ts";

const encoder = new TextEncoder();

const zipOf = Effect.fn("zipOf")(function* zipOf(name: string, text: string) {
  const deflated = yield* Effect.promise(() =>
    piped(encoder.encode(text), new CompressionStream("deflate-raw")).bytes()
  );
  const file = encoder.encode(name);
  const extra = new Uint8Array(4);
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04_03_4b_50, true);
  local.setUint16(26, file.length, true);
  local.setUint16(28, extra.length, true);
  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02_01_4b_50, true);
  central.setUint32(20, deflated.length, true);
  central.setUint16(28, file.length, true);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06_05_4b_50, true);
  end.setUint32(16, 30 + file.length + extra.length + deflated.length, true);
  return yield* Effect.promise(() =>
    new Blob([local, file, extra, deflated, central, file, end]).bytes()
  );
});

const row = (cells: Readonly<Record<number, string>>, width: number) =>
  Array.from({ length: width }, (_, at) => cells[at] ?? "").join("\t");

const COUNTRY = row(
  {
    0: "US",
    1: "USA",
    4: "United States",
    7: "331000000",
    8: "NA",
    10: "USD",
  },
  19
);
const REGION = "US.TX\tTexas\tTexas\t4736286";
const CITY = row(
  {
    1: "Austin",
    2: "Austin",
    3: "Austin TX,Ostin",
    8: "US",
    10: "TX",
    14: "961855",
  },
  19
);

const serve = (cities: string) =>
  Effect.map(zipOf("cities1000.txt", `${cities}\n`), (zip) =>
    web(({ url }) => {
      if (url === CITIES) {
        return new Response(zip);
      }
      if (url === COUNTRIES) {
        return new Response(`#ISO\tISO3\n${COUNTRY}\n`);
      }
      return url === REGIONS ? new Response(`${REGION}\n`) : refuse(404);
    })
  );

describe("geography", () => {
  it.effect("reads the columns it needs from GeoNames' three files", () =>
    Effect.gen(function* read() {
      const site = yield* serve(CITY);
      const files = yield* geography.pipe(Effect.provide(site.layer));
      expect(files).toStrictEqual({
        cities: [["Austin", "Austin", "Austin TX,Ostin", "US", "TX", 961_855]],
        countries: [["US", "USA", "United States", 331_000_000, "NA", "USD"]],
        regions: [["US.TX", "Texas", "Texas"]],
      });
    })
  );

  it.effect("fails on a row that is missing columns", () =>
    Effect.gen(function* failed() {
      const site = yield* serve("Austin\tAustin");
      const error = yield* Effect.flip(
        geography.pipe(Effect.provide(site.layer))
      );
      expect(error.url).toBe(CITIES);
    })
  );
});
