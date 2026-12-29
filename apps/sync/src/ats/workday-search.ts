import { Effect, Schema } from "effect";

import { broken, fetchJson, maybe } from "../http.ts";

const PAGE_SIZE = 20;
const SEARCH_LIMIT = 2000;
const FILTER_VALUES = 40;
const TRUNCATED_VALUES = 55;
const SINGLE_VALUE = new Set(["jobFamilyGroup", "timeType", "primaryLocation"]);

const FILTERS = new Set([...SINGLE_VALUE, "locationCountry", "locations"]);

export const Listed = Schema.Struct({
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
  const size =
    expected ??
    (first.total === SEARCH_LIMIT
      ? Math.max(
          first.total,
          ...choices
            .filter(({ name }) => SINGLE_VALUE.has(name))
            .map(({ total }) => total)
        )
      : first.total);
  const [best] = choices
    .filter(
      ({ name, items, total }) =>
        items.length > 1 &&
        total === size &&
        (expected !== undefined ||
          first.total > SEARCH_LIMIT ||
          (SINGLE_VALUE.has(name) && items.length !== TRUNCATED_VALUES))
    )
    .toSorted((a, b) => a.largest - b.largest);
  if (!best) {
    return [];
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
  return batches.map(({ ids, count }) => ({
    count,
    filters: { ...filters, [best.name]: ids },
  }));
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
  const first = page(0, {});
  const list = Effect.gen(function* list() {
    const jobs = new Map<string, typeof Listed.Type>();
    const queue: Query[] = [{ filters: {} }];
    const samples = new Set<string>();
    for (let query = queue.shift(); query; query = queue.shift()) {
      const { filters, count } = query;
      const start = yield* page(0, filters);
      const { total } = start;
      if (
        count !== undefined &&
        total !== count &&
        !(total === SEARCH_LIMIT && count > total)
      ) {
        return yield* broken(url, "Workday filter count changed");
      }
      if (total >= SEARCH_LIMIT) {
        const parts = split(start, query);
        if (parts.length) {
          for (const job of start.jobPostings) {
            if (job.externalPath) {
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
      const before = jobs.size;
      let unpublished = 0;
      let offset = 0;
      let pages: readonly Page[] = [start];
      while (pages.length > 0) {
        for (const { jobPostings } of pages) {
          offset += PAGE_SIZE;
          for (const job of jobPostings) {
            if (job.externalPath) {
              jobs.set(job.externalPath, job);
            } else {
              unpublished += 1;
            }
          }
          if (jobs.size - before + unpublished !== Math.min(offset, total)) {
            return yield* broken(url, "Workday results changed while paging");
          }
        }
        pages = yield* Effect.forEach(
          pageOffsets(offset, total),
          (at) => page(at, filters),
          { concurrency: 8 }
        );
      }
    }
    if ([...samples].some((path) => !jobs.has(path))) {
      return yield* broken(url, "Workday filters missed listed jobs");
    }
    return [...jobs.values()];
  });
  return { first, list };
};
