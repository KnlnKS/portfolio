import { Effect, Schema, Struct } from "effect";
import { Command, Route, Router } from "effect/ui";

const text = Schema.optional(Schema.String);
const page = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed(1))
);

const companyFilterRow = { hiring: text, inv: text, sort: text, status: text };
const jobFilterRow = {
  company: text,
  days: text,
  fn: text,
  inv: text,
  level: text,
  loc: text,
  only: text,
  pay: text,
  sort: text,
  status: text,
  wp: text,
};
const companyFilters = { ...companyFilterRow, q: text };
const jobFilters = { ...jobFilterRow, q: text };

export const COMPANY_FILTERS = Struct.keys(companyFilters);
export const JOB_FILTERS = Struct.keys(jobFilters);

const FILTER_ROWS = {
  Companies: Struct.keys(companyFilterRow),
  Jobs: Struct.keys(jobFilterRow),
};

export const AppRoute = Route.union({
  Companies: Route.make("/companies", { search: { ...companyFilters, page } }),
  Company: Route.make("/companies/:slug", {
    params: { slug: Schema.String },
  }),
  Investors: Route.make("/investors"),
  Job: Route.make("/jobs/:key", { params: { key: Schema.String } }),
  Jobs: Route.make("/", { search: { ...jobFilters, page } }),
  NotFound: Route.make("/*"),
});

export const CompaniesRoute = AppRoute.subset(["Companies"]);
export const JobsRoute = AppRoute.subset(["Jobs"]);
export const ListRoute = AppRoute.subset(["Companies", "Jobs"]);
type ListRoute = typeof ListRoute.Type;

export const list = (value: string | undefined) =>
  value?.split(",").filter(Boolean) ?? [];

export const among = <A extends string>(values: readonly A[], value?: string) =>
  values.filter((known) => list(value).includes(known));

export const toggled = (keys: readonly string[], key: string) =>
  keys.includes(key) ? keys.filter((kept) => kept !== key) : [...keys, key];

const patchFilters = (
  route: ListRoute,
  values: Record<string, string | undefined>
) =>
  Router.patchSearch(AppRoute, route, { ...values, page: undefined }).pipe(
    Command.asNoop
  );

export const setFilter = (route: ListRoute, name: string, value: string) =>
  patchFilters(route, { [name]: value || undefined });

const rowOf = (route: ListRoute): readonly string[] => FILTER_ROWS[route._tag];

export const clearFilters = (route: ListRoute) =>
  patchFilters(
    route,
    Object.fromEntries(rowOf(route).map((name) => [name, undefined]))
  );

export const filtered = (route: ListRoute) => {
  const search: Readonly<Record<string, unknown>> = route.search;
  return rowOf(route).some((name) => Boolean(search[name]));
};

export const goToPage = (route: ListRoute, to: number) =>
  Router.patchSearch(
    AppRoute,
    route,
    { page: to },
    { history: "push", scroll: true }
  ).pipe(Command.asNoop);
