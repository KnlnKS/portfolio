import { Effect, Schema } from "effect";
import { Route } from "effect/ui";

// Every filter is a short string in the URL; multi-selects are comma lists.
const text = Schema.optional(Schema.String);
const page = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed(1))
);

export const AppRoute = Route.union({
  Companies: Route.make("/companies", {
    search: { hiring: text, inv: text, page, q: text },
  }),
  Company: Route.make("/companies/:slug", {
    params: { slug: Schema.String },
  }),
  Investors: Route.make("/investors"),
  Job: Route.make("/jobs/:company/:id", {
    params: { company: Schema.String, id: Schema.String },
  }),
  Jobs: Route.make("/", {
    search: {
      company: text,
      days: text,
      fn: text,
      inv: text,
      level: text,
      loc: text,
      page,
      pay: text,
      q: text,
      saved: text,
      wp: text,
    },
  }),
  NotFound: Route.make("/*"),
});
