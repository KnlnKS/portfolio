import { Effect, Schema } from "effect";

import { broken, fetchJson, maybe } from "../http.ts";

const PAGE_SIZE = 20;
const SEARCH_LIMIT = 2000;
const FILTER_VALUES = 40;
const TRUNCATED_VALUES = 55;
const COUNTED_FACETS = new Set([
  "jobFamilyGroup",
  "timeType",
  "primaryLocation",
]);

const FILTERS = new Set([
  ...COUNTED_FACETS,
  "workerSubType",
  "locationCountry",
  "locations",
]);

export const Listed = Schema.Struct({
  bulletFields: maybe(Schema.Array(Schema.String)),
  externalPath: Schema.String.check(
    Schema.isPattern(/^\/job\/(?!.*(?:\.|%2e){2}\/)[^?#\\\s]+$/iu)
  ),
  title: Schema.NonEmptyString,
});
const Unpublished = Schema.Struct({
  bulletFields: Schema.NonEmptyArray(Schema.NonEmptyString),
  externalPath: Schema.optionalKey(Schema.Never),
  title: Schema.optionalKey(Schema.Never),
});
const Page = Schema.Struct({
  total: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  jobPostings: Schema.Array(Schema.Union([Listed, Unpublished])),
  facets: maybe(Schema.Array(Schema.Unknown)),
});
const Group = Schema.Struct({
  facetParameter: Schema.NonEmptyString,
  values: Schema.Array(Schema.Unknown),
});
const Choice = Schema.Struct({
  id: Schema.NonEmptyString,
  count: Schema.Int.check(Schema.isGreaterThan(0)),
});
type Page = typeof Page.Type;
type Filters = Readonly<Record<string, readonly string[]>>;
interface Query {
  readonly filters: Filters;
  readonly count?: number;
}

const groups = (facets: readonly unknown[]) =>
  facets
    .filter(Schema.is(Group))
    .flatMap((group) =>
      group.facetParameter === "locationMainGroup"
        ? group.values.filter(Schema.is(Group))
        : [group]
    );

const split = (first: Page, { filters, count: expected }: Query) => {
  const choices = groups(first.facets ?? []).flatMap(
    ({ facetParameter: name, values }) => {
      if (
        name in filters ||
        !FILTERS.has(name) ||
        !values.every(Schema.is(Choice))
      ) {
        return [];
      }
      let total = 0;
      let largest = 0;
      for (const { count } of values) {
        total += count;
        largest = Math.max(largest, count);
      }
      return [{ name, items: values, total, largest }];
    }
  );
  const capped = first.total === SEARCH_LIMIT && expected === undefined;
  const totalOf = (key: string) =>
    choices.find(
      ({ name, items }) => name === key && items.length !== TRUNCATED_VALUES
    )?.total;
  const time = totalOf("timeType");
  const confirmed =
    capped && time && time > SEARCH_LIMIT && totalOf("workerSubType") === time
      ? time
      : undefined;
  const size =
    expected ??
    confirmed ??
    (capped
      ? Math.max(
          first.total,
          ...choices
            .filter(({ name }) => COUNTED_FACETS.has(name))
            .map(({ total }) => total)
        )
      : first.total);
  const [best] = choices
    .filter(
      ({ name, items, total, largest }) =>
        items.length > 1 &&
        (!capped ||
          (COUNTED_FACETS.has(name) && items.length !== TRUNCATED_VALUES)) &&
        (total === size ||
          (confirmed &&
            name === "jobFamilyGroup" &&
            total > size &&
            largest < SEARCH_LIMIT))
    )
    .toSorted((a, b) => a.largest - b.largest);
  if (!best) {
    return null;
  }
  const batches: { ids: string[]; count: number }[] = [];
  for (const { id, count } of best.items) {
    const last = batches.at(-1);
    if (
      last &&
      last.ids.length < FILTER_VALUES &&
      last.count + count < SEARCH_LIMIT
    ) {
      last.ids.push(id);
      last.count += count;
    } else {
      batches.push({ ids: [id], count });
    }
  }
  return {
    union: best.total > size ? size : undefined,
    parts: batches.map(({ ids, count }) => ({
      count,
      filters: { ...filters, [best.name]: ids },
    })),
  };
};

const pageOffsets = (start: number, total: number) =>
  Array.from(
    { length: Math.min(8, Math.ceil((total - start) / PAGE_SIZE)) },
    (_, index) => start + index * PAGE_SIZE
  );

export const workdaySearch = (url: string) => {
  const page = (offset: number, appliedFacets: Filters) =>
    fetchJson(url, Page, {
      body: { appliedFacets, limit: PAGE_SIZE, offset, searchText: "" },
    });
  const collect = Effect.fnUntraced(function* collect(
    start: Page,
    filters: Filters,
    jobs: Map<string, typeof Listed.Type>,
    unpublishedIds: Set<string> | undefined
  ) {
    const { total } = start;
    const batch = unpublishedIds && new Set<string>();
    const before = jobs.size;
    let unpublishedCount = 0;
    let offset = 0;
    let pages: readonly Page[] = [start];
    while (pages.length > 0) {
      for (const { jobPostings } of pages) {
        offset += PAGE_SIZE;
        for (const job of jobPostings) {
          if (job.externalPath === undefined) {
            unpublishedCount += 1;
            unpublishedIds?.add(JSON.stringify(job.bulletFields));
          } else {
            batch?.add(job.externalPath);
            jobs.set(job.externalPath, job);
          }
        }
        if (
          (batch?.size ?? jobs.size - before) + unpublishedCount !==
          Math.min(offset, total)
        ) {
          return yield* broken(url, "Workday results changed while paging");
        }
      }
      pages = yield* Effect.forEach(
        pageOffsets(offset, total),
        (at) => page(at, filters),
        { concurrency: 8 }
      );
    }
    return yield* Effect.void;
  });
  const first = page(0, {});
  const list = Effect.gen(function* list() {
    const jobs = new Map<string, typeof Listed.Type>();
    const queue: Query[] = [{ filters: {} }];
    let union: number | undefined;
    const unpublishedIds = new Set<string>();
    const samples = new Set<string>();
    for (let query = queue.shift(); query; query = queue.shift()) {
      const { filters, count } = query;
      const start = yield* page(0, filters);
      const { total } = start;
      if (
        count !== undefined &&
        total !== count &&
        !(union && total < count) &&
        !(total === SEARCH_LIMIT && count > total)
      ) {
        return yield* broken(url, "Workday filter count changed");
      }
      if (total >= SEARCH_LIMIT) {
        const plan = split(start, query);
        if (plan) {
          const { parts, union: expected } = plan;
          union = expected;
          for (const job of start.jobPostings) {
            if (job.externalPath !== undefined) {
              samples.add(job.externalPath);
            }
          }
          for (const part of parts) {
            if (part.count >= SEARCH_LIMIT) {
              queue.unshift(part);
            } else {
              queue.push(part);
            }
          }
          continue;
        }
        if (total === SEARCH_LIMIT) {
          return yield* broken(
            url,
            "Workday capped a search without a complete split"
          );
        }
      }
      yield* collect(start, filters, jobs, union ? unpublishedIds : undefined);
    }
    if (union && jobs.size + unpublishedIds.size !== union) {
      return yield* broken(
        url,
        "Workday job families did not cover the confirmed total"
      );
    }
    if ([...samples].some((path) => !jobs.has(path))) {
      return yield* broken(url, "Workday filters missed listed jobs");
    }
    return [...jobs.values()];
  });
  return { first, list };
};
