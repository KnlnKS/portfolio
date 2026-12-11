import { piped } from "@portfolio/core/snapshot";
import { Effect, Schema } from "effect";

import { broken, decodeFrom, fetchBytes, fetchText } from "./http.ts";

const DUMP = "https://download.geonames.org/export/dump";
export const CITIES = `${DUMP}/cities1000.zip`;
export const REGIONS = `${DUMP}/admin1CodesASCII.txt`;
export const COUNTRIES = `${DUMP}/countryInfo.txt`;

const Text = Schema.String;
const Count = Schema.FiniteFromString;

const Country = Schema.Tuple([Text, Text, Text, Count, Text, Text]);
const COUNTRY_COLUMNS = [0, 1, 4, 7, 8, 10];

const Region = Schema.Tuple([Text, Text, Text]);
const REGION_COLUMNS = [0, 1, 2];

const City = Schema.Tuple([Text, Text, Text, Text, Text, Count]);
const CITY_COLUMNS = [1, 2, 3, 8, 10, 14];

const table =
  <A>(url: string, columns: readonly number[], row: Schema.Codec<A, unknown>) =>
  (text: string) =>
    decodeFrom(
      url,
      Schema.Array(row)
    )(
      text
        .split("\n")
        .filter((line) => line !== "" && !line.startsWith("#"))
        .map((line) => {
          const cells = line.split("\t");
          return columns.map((at) => cells[at]);
        })
    );

const END_OF_DIRECTORY = 22;

const unzipOnlyFile = (url: string, zip: ArrayBuffer) =>
  Effect.try({
    catch: (cause) => broken(url, cause),
    try: () => {
      const view = new DataView(zip);
      const entry = view.getUint32(
        zip.byteLength - END_OF_DIRECTORY + 16,
        true
      );
      const size = view.getUint32(entry + 20, true);
      const start = 30 + view.getUint16(26, true) + view.getUint16(28, true);
      return new Uint8Array(zip, start, size);
    },
  }).pipe(
    Effect.flatMap((deflated) =>
      Effect.tryPromise({
        catch: (cause) => broken(url, cause),
        try: () =>
          piped(deflated, new DecompressionStream("deflate-raw")).text(),
      })
    )
  );

export const geography = Effect.all(
  {
    cities: fetchBytes(CITIES).pipe(
      Effect.flatMap((zip) => unzipOnlyFile(CITIES, zip)),
      Effect.flatMap(table(CITIES, CITY_COLUMNS, City))
    ),
    countries: fetchText(COUNTRIES).pipe(
      Effect.flatMap(table(COUNTRIES, COUNTRY_COLUMNS, Country))
    ),
    regions: fetchText(REGIONS).pipe(
      Effect.flatMap(table(REGIONS, REGION_COLUMNS, Region))
    ),
  },
  { concurrency: "unbounded" }
);

export type Geography = Effect.Success<typeof geography>;
