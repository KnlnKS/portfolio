import { Effect, Schema, Struct } from "effect";
import { Command, Route, Router } from "effect/ui";

const text = Schema.optional(Schema.String);
const page = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed(1))
);

const companyFilters = {
  inv: text,
  q: text,
  sort: text,
  status: text,
};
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
export const JOB_FILTERS = Struct.keys(jobFilters);

export const postingPath = (key: string) => `/go/${key}` as const;

export const SITE = "https://portfolio.kunalan-k-subagaran.workers.dev";

export const AppRoute = Route.union({
  Companies: Route.make("/companies", { search: { ...companyFilters, page } }),
  Company: Route.make("/companies/:slug", {
    params: { slug: Schema.String },
  }),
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

export const sorting = <A extends string>(
  choices: readonly ["relevance", A, ...A[]],
  { q, sort }: ListRoute["search"]
) => {
  const words = q?.trim();
  const orders = words ? choices : choices.slice(1);
  const fallback = words ? choices[0] : choices[1];
  return { fallback, orders, sort: among(orders, sort)[0] ?? fallback };
};

export const toggled = (keys: readonly string[], key: string) =>
  keys.includes(key) ? keys.filter((value) => value !== key) : [...keys, key];

const FIRST_PAGE: Record<string, undefined> = { page: undefined };

const patchFilters = (
  route: ListRoute,
  values: Record<string, string | undefined>,
  history: "push" | "replace"
) =>
  Router.patchSearch(
    AppRoute,
    route,
    { ...values, ...FIRST_PAGE },
    { history }
  ).pipe(Command.asNoop);

export const setFilter = (route: ListRoute, name: string, value: string) =>
  patchFilters(
    route,
    { [name]: value || undefined },
    name === "q" && route.search.q ? "replace" : "push"
  );

export const backedBy = ({ search }: typeof JobsRoute.Type, slug: string) =>
  AppRoute.Jobs.href({
    search: {
      ...search,
      inv: [...new Set([...list(search.inv), slug])].join(","),
      page: 1,
    },
  });

const active = (route: ListRoute) =>
  Object.entries<unknown>(route.search).filter(
    ([name, value]) => name !== "page" && Boolean(value)
  );

export const clearFilters = (route: ListRoute) =>
  patchFilters(
    route,
    Object.fromEntries(active(route).map(([name]) => [name, undefined])),
    "push"
  );

export const filtered = (route: ListRoute) => active(route).length > 0;

export const goToPage = (route: ListRoute, to: number) =>
  Router.patchSearch(
    AppRoute,
    route,
    { page: to },
    { history: "push", scroll: true }
  ).pipe(Command.asNoop);
