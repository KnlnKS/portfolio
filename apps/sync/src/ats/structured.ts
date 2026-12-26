import { Effect, Option, Schema } from "effect";

import { broken, maybe, parseJson } from "../http.ts";
import { annual } from "./connector.ts";

const SCRIPTS =
  /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/giu;

export const JobPosting = Schema.Struct({
  "@type": Schema.Literal("JobPosting"),
  baseSalary: maybe(
    Schema.Struct({
      currency: maybe(Schema.String),
      value: maybe(
        Schema.Struct({
          maxValue: maybe(Schema.Number),
          minValue: maybe(Schema.Number),
          unitText: maybe(Schema.String),
        })
      ),
    })
  ),
  datePosted: maybe(Schema.String),
  description: maybe(Schema.String),
});

export const jobPostingIn = Effect.fnUntraced(function* jobPostingIn<A>(
  url: string,
  html: string,
  schema: Schema.Codec<A, unknown>
) {
  for (const [, json = ""] of html.matchAll(SCRIPTS)) {
    const posting = yield* Effect.option(parseJson(url, schema)(json));
    if (Option.isSome(posting)) {
      return posting.value;
    }
  }
  return yield* broken(url, "The job page describes no job");
});

export const stated = ({
  baseSalary,
  datePosted,
  description = "",
}: typeof JobPosting.Type) => ({
  description,
  pay: annual(
    baseSalary?.value?.minValue,
    baseSalary?.value?.maxValue,
    baseSalary?.currency,
    baseSalary?.value?.unitText
  ),
  postedAt: datePosted,
});
