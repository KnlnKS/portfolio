import { Effect, Schema, Struct } from "effect";
import { Command, Route, Router } from "effect/ui";

const text = Schema.optional(Schema.String);
const page = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed(1))
);

const companyFilters = {
  hiring: text,
  inv: text,
  q: text,
  sort: text,
  status: text,
};
const investorFilters = { q: text, sort: text, status: text };
const jobFilters = {
  company: text,
  days: text,
  fn: text,
  inv: text,
  level: text,
  loc: text,
  only: text,
  pay: text,
  q: text,
  sort: text,
  status: text,
  wp: text,
};

export const COMPANY_FILTERS = Struct.keys(companyFilters);
export const INVESTOR_FILTERS = Struct.keys(investorFilters);
export const JOB_FILTERS = Struct.keys(jobFilters);

export const AppRoute = Route.union({
  Companies: Route.make("/companies", { search: { ...companyFilters, page } }),
  Company: Route.make("/companies/:slug", {
    params: { slug: Schema.String },
  }),
  Investors: Route.make("/investors", { search: investorFilters }),
  Job: Route.make("/jobs/:key", { params: { key: Schema.String } }),
  Jobs: Route.make("/", { search: { ...jobFilters, page } }),
  NotFound: Route.make("/*"),
});

export const CompaniesRoute = AppRoute.subset(["Companies"]);
export const InvestorsRoute = AppRoute.subset(["Investors"]);
export const JobsRoute = AppRoute.subset(["Jobs"]);
export const ListRoute = AppRoute.subset(["Companies", "Investors", "Jobs"]);
type ListRoute = typeof ListRoute.Type;
type PagedRoute = typeof CompaniesRoute.Type | typeof JobsRoute.Type;

export const list = (value: string | undefined) =>
  value?.split(",").filter(Boolean) ?? [];

export const among = <A extends string>(values: readonly A[], value?: string) =>
  values.filter((known) => list(value).includes(known));

export const toggled = (keys: readonly string[], key: string) =>
  keys.includes(key) ? keys.filter((kept) => kept !== key) : [...keys, key];

const EXCLUDED = "-";

export const excluding = (key: string) => `${EXCLUDED}${key}`;

export const cycled = (keys: readonly string[], key: string) => {
  if (keys.includes(key)) {
    return keys.map((kept) => (kept === key ? excluding(key) : kept));
  }
  return keys.includes(excluding(key))
    ? keys.filter((kept) => kept !== excluding(key))
    : [...keys, key];
};

export const investorsIn = (value: string | undefined) => {
  const keys = list(value);
  return {
    investors: keys.filter((key) => !key.startsWith(EXCLUDED)),
    withoutInvestors: keys.flatMap((key) =>
      key.startsWith(EXCLUDED) ? [key.slice(EXCLUDED.length)] : []
    ),
  };
};

const FIRST_PAGE: Record<string, undefined> = { page: undefined };

const patchFilters = (
  route: ListRoute,
  values: Record<string, string | undefined>
) =>
  Router.patchSearch(AppRoute, route, { ...values, ...FIRST_PAGE }).pipe(
    Command.asNoop
  );

export const setFilter = (route: ListRoute, name: string, value: string) =>
  patchFilters(route, { [name]: value || undefined });

const active = (route: ListRoute) =>
  Object.entries<unknown>(route.search).filter(
    ([name, value]) => name !== "page" && Boolean(value)
  );

export const clearFilters = (route: ListRoute) =>
  patchFilters(
    route,
    Object.fromEntries(active(route).map(([name]) => [name, undefined]))
  );

export const filtered = (route: ListRoute) => active(route).length > 0;

export const goToPage = (route: PagedRoute, to: number) =>
  Router.patchSearch(
    AppRoute,
    route,
    { page: to },
    { history: "push", scroll: true }
  ).pipe(Command.asNoop);
