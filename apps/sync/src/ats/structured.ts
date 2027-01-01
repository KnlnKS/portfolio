import { Effect, Option, Predicate, Schema } from "effect";
import { decodeHTML } from "entities";

import { broken } from "../http.ts";
import { locatedAt, unaddressed } from "./connector.ts";
import { annual } from "./stated-pay.ts";

const SCRIPTS =
  /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/giu;
const LINE_BREAKS_WITHIN_TEXT = /\p{Cc}+/gu;
const MARKUP = /<[a-z]/iu;

const ifValid = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(schema).pipe(
    Schema.catchDecoding(() => Effect.succeedNone)
  );

const Figure = Schema.Union([Schema.Finite, Schema.FiniteFromString]);

const oneOrMore = <S extends Schema.Top>(schema: S) =>
  Schema.Union([Schema.Array(schema), schema]);

const JobPosting = Schema.Struct({
  "@type": Schema.Literal("JobPosting"),
  applicantLocationRequirements: ifValid(
    oneOrMore(Schema.Struct({ name: Schema.NonEmptyString }))
  ),
  baseSalary: ifValid(
    Schema.Struct({
      currency: ifValid(Schema.String),
      value: ifValid(
        Schema.Struct({
          maxValue: ifValid(Figure),
          minValue: ifValid(Figure),
          unitText: ifValid(Schema.String),
          value: ifValid(Figure),
        })
      ),
    })
  ),
  datePosted: ifValid(Schema.String),
  identifier: ifValid(Schema.Struct({ value: Schema.NonEmptyString })),
  description: ifValid(Schema.String),
  jobLocation: ifValid(
    oneOrMore(
      Schema.Struct({
        address: ifValid(
          Schema.Union([
            Schema.String,
            Schema.Struct({
              addressCountry: ifValid(
                Schema.Union([
                  Schema.String,
                  Schema.Struct({ name: Schema.String }),
                ])
              ),
              addressLocality: ifValid(Schema.String),
              addressRegion: ifValid(Schema.String),
            }),
          ])
        ),
      })
    )
  ),
  jobLocationType: ifValid(Schema.String),
  title: ifValid(Schema.String),
  url: ifValid(Schema.String),
});
type JobPosting = typeof JobPosting.Type;

const nodesIn = (data: unknown): readonly unknown[] => {
  if (Array.isArray(data)) {
    return data.flatMap(nodesIn);
  }
  return Predicate.hasProperty(data, "@graph")
    ? nodesIn(data["@graph"])
    : [data];
};

const decodeJson = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Unknown)
);
const decodePosting = Schema.decodeUnknownOption(JobPosting);

export const jobPostingsIn = (html: string): readonly JobPosting[] =>
  Array.from(html.matchAll(SCRIPTS), ([, json = ""]) =>
    decodeJson(json.replaceAll(LINE_BREAKS_WITHIN_TEXT, " "))
  )
    .flatMap(Option.toArray)
    .flatMap(nodesIn)
    .flatMap((node) => Option.toArray(decodePosting(node)));

export const jobPostingIn = (url: string, html: string) => {
  const [posting] = jobPostingsIn(html);
  return posting
    ? Effect.succeed(posting)
    : Effect.fail(broken(url, "The job page describes no job"));
};

export const asHtml = (description: string) => {
  if (MARKUP.test(description)) {
    return description;
  }
  const decoded = decodeHTML(description);
  return MARKUP.test(decoded) ? decoded : decoded.replaceAll("\n", "<p>");
};

type Address = NonNullable<
  Extract<JobPosting["jobLocation"], { readonly address?: unknown }>
>["address"];

const placeOf = (address: Address) => {
  if (address === undefined || typeof address === "string") {
    return unaddressed(address ?? "");
  }
  const { addressCountry, addressLocality, addressRegion } = address;
  return locatedAt(
    addressLocality,
    addressRegion,
    typeof addressCountry === "string" ? addressCountry : addressCountry?.name
  );
};

export const stated = ({
  baseSalary,
  datePosted,
  description = "",
  jobLocation = [],
  jobLocationType,
}: Partial<JobPosting>) => ({
  description: asHtml(description),
  locations: [jobLocation].flat().map(({ address }) => placeOf(address)),
  pay: annual(
    baseSalary?.value?.minValue ?? baseSalary?.value?.value,
    baseSalary?.value?.maxValue,
    baseSalary?.currency,
    baseSalary?.value?.unitText
  ),
  postedAt: datePosted,
  workplace: jobLocationType === "TELECOMMUTE" ? ("remote" as const) : null,
});
