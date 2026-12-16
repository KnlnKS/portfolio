import { Effect, Option, Predicate, Schema } from "effect";

import { broken, decodeFrom, fetchText } from "../http.ts";

export const NEXT_DATA =
  /<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/su;

const CHUNK = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/gsu;
const ROW = /^[0-9a-f]+:(?=[[{])/u;

const decodeChunk = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.String)
);
const decodeRow = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Unknown)
);

const rowsOf = (html: string) =>
  [...html.matchAll(CHUNK)]
    .map(([, chunk]) => Option.getOrElse(decodeChunk(`"${chunk}"`), () => ""))
    .join("")
    .split("\n")
    .filter((row) => ROW.test(row))
    .flatMap((row) => Option.toArray(decodeRow(row.replace(ROW, ""))));

const listWith = (value: unknown, key: string): unknown => {
  if (!Predicate.isObjectOrArray(value)) {
    return undefined;
  }
  if (
    Array.isArray(value) &&
    value.every(Predicate.isObject) &&
    value.some(Predicate.hasProperty(key))
  ) {
    return value;
  }
  for (const inner of Object.values(value)) {
    const found = listWith(inner, key);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
};

export const nextList = <A>(
  url: string,
  key: string,
  item: Schema.Codec<A, unknown>
) =>
  fetchText(url).pipe(
    Effect.flatMap((html) => {
      const found = listWith(rowsOf(html), key);
      return found === undefined
        ? Effect.fail(broken(url, `No list of items with "${key}" on the page`))
        : decodeFrom(url, Schema.Array(item))(found);
    })
  );
