import { expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect } from "effect";

import { workdaySearch } from "../src/ats/workday-search.ts";
import { web } from "./support.ts";

const URL = "https://acme.wd1.myworkdayjobs.com/wday/cxs/acme/Site/jobs";
const offsetOf = (body: string) => Number(/"offset":(\d+)/u.exec(body)?.[1]);
const rows = (start: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    externalPath: `/job/Role_${start + i}`,
    title: "Role",
  }));
const facet = (facetParameter: string, counts: readonly number[]) => ({
  facetParameter,
  values: counts.map((count, id) => ({ count, id: String(id) })),
});
const result = (
  total: number,
  jobPostings: (ReturnType<typeof rows>[number] | { bulletFields: string[] })[],
  facets: readonly unknown[] = []
) => Response.json({ facets, jobPostings, total });

it.effect.prop(
  "reuses every filter on subsequent pages and narrows a capped child by a second dimension",
  { part: between(1, 39), extra: between(1, 15) },
  Effect.fnUntraced(function* filtered({ part, extra }) {
    const total = 2000 + part + extra;
    const first = facet("jobFamilyGroup", [2000 + part, extra]);
    const site = web(({ body }) => {
      const offset = offsetOf(body);
      if (!body.includes("jobFamilyGroup")) {
        return result(2000, rows(0, 20), [
          first,
          facet("workerSubType", [2500, 2500]),
          facet("timeType", [5, 4]),
        ]);
      }
      if (body.includes('"jobFamilyGroup":["1"]')) {
        return result(extra, rows(2000 + part, extra));
      }
      if (!body.includes("primaryLocation")) {
        return result(2000, rows(0, 20), [
          first,
          {
            facetParameter: "locationMainGroup",
            values: [facet("primaryLocation", [990, 10, 1000 + part])],
          },
        ]);
      }
      const left = body.includes('"primaryLocation":["0","1"]');
      const count = left ? 1000 : 1000 + part;
      return result(
        offset === 0 ? count : 0,
        rows((left ? 0 : 1000) + offset, Math.min(20, count - offset))
      );
    });
    const jobs = yield* workdaySearch(URL).list.pipe(
      Effect.provide(site.layer)
    );
    expect(Array.from(jobs, (x) => x.externalPath).toSorted()).toStrictEqual(
      rows(0, total)
        .map((x) => x.externalPath)
        .toSorted()
    );
    expect(site.asked).toHaveLength(3 + 50 + Math.ceil((1000 + part) / 20));
  }),
  { arbitrary: { runs: 4 } }
);

it.effect(
  "rejects a changed count, duplicate results or a job missing from the split",
  Effect.fnUntraced(function* drift() {
    for (const problem of ["count", "overlap", "omitted"]) {
      const site = web(({ body }) => {
        const offset = offsetOf(body);
        if (body.includes('"timeType":["0"]')) {
          return result(problem === "count" ? 999 : 1000, rows(offset, 20));
        }
        if (body.includes('"timeType":["1"]')) {
          return result(
            1001,
            rows(
              offset + (problem === "overlap" ? 999 : 1000),
              Math.min(20, 1001 - offset)
            )
          );
        }
        return result(2000, rows(problem === "omitted" ? 5000 : 0, 20), [
          facet("timeType", [1000, 1001]),
        ]);
      });
      yield* workdaySearch(URL).list.pipe(
        Effect.flip,
        Effect.provide(site.layer)
      );
      expect(site.asked).toHaveLength(
        { count: 2, overlap: 52, omitted: 102 }[problem] ?? 0
      );
    }
  })
);

it.effect(
  "checks that capped groups can be split before paging smaller groups",
  Effect.fnUntraced(function* unsplittable() {
    const site = web(({ body }) => {
      if (!body.includes("timeType")) {
        return result(2000, rows(0, 20), [facet("timeType", [1980, 2001])]);
      }
      if (body.includes('"timeType":["1"]')) {
        return result(2000, rows(1980, 20));
      }
      return result(1980, rows(offsetOf(body), 20));
    });
    yield* workdaySearch(URL).list.pipe(
      Effect.flip,
      Effect.provide(site.layer)
    );
    expect(site.asked).toHaveLength(2);
  })
);

it.effect(
  "checks page size without publishing a hidden requisition",
  Effect.fnUntraced(function* hidden() {
    const site = web(() =>
      result(2, [{ bulletFields: ["JR366412"] }, ...rows(1, 1)])
    );
    expect(
      yield* workdaySearch(URL).list.pipe(Effect.provide(site.layer))
    ).toStrictEqual(rows(1, 1));
  })
);

it.effect("verifies the union of public and hidden requisitions", () =>
  Effect.gen(function* families() {
    for (const missing of [0, 1]) {
      const site = web(({ body }) => {
        if (!body.includes("jobFamilyGroup")) {
          return result(2000, rows(0, 20), [
            facet("jobFamilyGroup", [1600, 300, 108]),
            facet("workerSubType", [2001, 4]),
            facet("timeType", [2002, 3]),
          ]);
        }
        const left = body.includes('"jobFamilyGroup":["0","1"]');
        const offset = offsetOf(body);
        const total = left ? 1899 : 108;
        const page = rows(
          (left ? 0 : 1897 - missing) + offset,
          Math.min(20, total - offset)
        );
        return result(
          total,
          page.map((job) =>
            job.externalPath === "/job/Role_1898"
              ? { bulletFields: ["JR1898"] }
              : job
          )
        );
      });
      const read = workdaySearch(URL).list.pipe(Effect.provide(site.layer));
      if (missing) {
        yield* Effect.flip(read);
      } else {
        expect(yield* read).toStrictEqual([
          ...rows(0, 1898),
          ...rows(1899, 106),
        ]);
      }
    }
  })
);
