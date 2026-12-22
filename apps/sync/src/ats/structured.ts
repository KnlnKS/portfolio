import { Array as Arr, Effect, Schema } from "effect";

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

export const jobPostingIn =
  <A>(url: string, schema: Schema.Codec<A, unknown>) =>
  (html: string) =>
    Effect.forEach([...html.matchAll(SCRIPTS)], ([, json = ""]) =>
      parseJson(url, schema)(json).pipe(Effect.option)
    ).pipe(
      Effect.map(Arr.getSomes),
      Effect.flatMap(([posting]) =>
        posting
          ? Effect.succeed(posting)
          : Effect.fail(broken(url, "The job page describes no job"))
      )
    );

export const stated = ({
  baseSalary,
  datePosted,
  description = "",
}: typeof JobPosting.Type) => ({
  description,
  pay: Arr.fromNullishOr(
    annual(
      baseSalary?.value?.minValue,
      baseSalary?.value?.maxValue,
      baseSalary?.currency,
      baseSalary?.value?.unitText
    )
  ),
  postedAt: datePosted,
});
