import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import {
  CompanyDetail,
  GROUPS_PER_PAGE,
  JobLinks,
  PAGE_SIZE,
} from "@portfolio/core/domain";
import { SHARDS, shardPath, shardRecord } from "@portfolio/core/ids";
import { decodeJobIndex } from "@portfolio/core/jobs";
import {
  BROTLI_JOB_INDEX,
  FIRST_JOBS,
  JOB_INDEX,
  SNAPSHOT_DIRECTORY,
  gunzip,
  linksOf,
  piped,
} from "@portfolio/core/snapshot";
import { Effect, FileSystem, Schema } from "effect";

import { newestOfEach } from "../src/normalize.ts";
import type { NormalizedJob } from "../src/normalize.ts";
import { writeSnapshot } from "../src/snapshot.ts";

const LARGEST = PAGE_SIZE + GROUPS_PER_PAGE + 1;

const addressOf = (title: string) => `https://jobs.example/${title}`;

const job = (title: string): NormalizedJob => ({
  fn: null,
  level: null,
  places: [],
  postedAtMillis: 0,
  requisition: title,
  role: title,
  salary: null,
  title,
  url: addressOf(title),
  workplace: "onsite",
});

const hiring = (count: number, slug = `hires-${count}`) => ({
  company: {
    describedBy: "",
    description: "",
    domain: `${slug}.com`,
    investors: [],
    name: slug,
    slug,
    status: "private" as const,
  },
  jobs: Array.from({ length: count }, (_, at) => job(`${slug} ${at}`)),
});

describe("writeSnapshot", () => {
  it.effect("writes the same searchable jobs in Brotli and gzip", () =>
    Effect.gen(function* encodings() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* writeSnapshot(root, {
        hour: 0,
        investors: [],
        logos: new Map(),
        results: [hiring(3)],
      });
      const data = `${root}/${SNAPSHOT_DIRECTORY}`;
      const br = yield* fs.readFile(`${data}/${BROTLI_JOB_INDEX}`);
      const gz = yield* fs.readFile(`${data}/${JOB_INDEX}`);
      const plain = yield* Effect.promise(() =>
        piped(
          new Uint8Array(br),
          new DecompressionStream("brotli")
        ).arrayBuffer()
      );
      expect(new Uint8Array(plain)).toStrictEqual(
        new Uint8Array(yield* gunzip(new Uint8Array(gz).buffer))
      );
      expect(decodeJobIndex(plain).count).toBe(3);
    }).pipe(Effect.provide(NodeServices.layer))
  );

  it.effect(
    "gives every company's page its own jobs, a page of them at most, counts them all and keeps the address of each",
    () =>
      Effect.gen(function* written() {
        const fs = yield* FileSystem.FileSystem;
        const root = yield* fs.makeTempDirectoryScoped();
        const counts = Array.from({ length: LARGEST }, (_, at) => at + 1);
        const grouped = hiring(PAGE_SIZE + 1, "various-locations");
        const newest = { ...job("Engineer"), requisition: "JR1" };
        grouped.jobs.push(
          { ...newest, postedAtMillis: 2 },
          {
            ...newest,
            requisition: "second",
            url: addressOf("second"),
            postedAtMillis: 1,
          },
          {
            ...newest,
            places: [["Europe", "France"]],
            url: addressOf("Paris"),
          }
        );
        yield* writeSnapshot(root, {
          hour: 0,
          investors: [],
          logos: new Map(),
          results: [
            { ...grouped, jobs: newestOfEach(grouped.jobs) },
            ...counts.map((count) => hiring(count)),
          ],
        });
        const data = `${root}/${SNAPSHOT_DIRECTORY}`;
        expect(yield* fs.readDirectory(`${data}/companies`)).toHaveLength(
          SHARDS
        );
        expect(yield* fs.readDirectory(`${data}/links`)).toHaveLength(
          counts.length + 1
        );
        const first = yield* Schema.decodeEffect(
          Schema.fromJsonString(FIRST_JOBS.schema)
        )(yield* fs.readFileString(`${data}/${FIRST_JOBS.path}`));
        expect(first.groups[0]?.rows[0]?.map(({ url }) => url)).toStrictEqual([
          newest.url,
          addressOf("second"),
          addressOf("Paris"),
        ]);
        expect(
          first.groups[0]?.rows[0]?.map(({ requisition }) => requisition)
        ).toStrictEqual([
          "various-locations:JR1",
          "various-locations:second",
          "various-locations:JR1",
        ]);
        const record = Effect.fnUntraced(function* record(slug: string) {
          const zipped = yield* fs.readFile(`${data}/${shardPath(slug)}`);
          const shard = yield* gunzip(new Uint8Array(zipped).buffer);
          return yield* Schema.decodeEffect(
            Schema.fromJsonString(CompanyDetail)
          )(shardRecord(new TextDecoder().decode(shard), slug) ?? "");
        });
        const { jobs: page } = yield* record("various-locations");
        expect(page.total).toBe(PAGE_SIZE + 2);
        expect(page.rows).toHaveLength(PAGE_SIZE);
        expect(page.rows[0]).toStrictEqual(first.groups[0]?.rows[0]);
        for (const count of counts) {
          const slug = `hires-${count}`;
          const { jobs } = yield* record(slug);
          const links = yield* Schema.decodeEffect(
            Schema.fromJsonString(JobLinks)
          )(yield* fs.readFileString(`${data}/${linksOf(slug).path}`));
          expect(
            Object.values(links)
              .map(({ url }) => url)
              .toSorted()
          ).toStrictEqual(
            Array.from({ length: count }, (_, at) =>
              addressOf(`${slug} ${at}`)
            ).toSorted()
          );
          for (const { key, title, url, requisition } of jobs.rows.flat()) {
            expect(links[key]).toStrictEqual({
              url: addressOf(title),
              requisition: `${slug}:${title}`,
            });
            expect({ url, requisition }).toStrictEqual(links[key]);
          }
          expect(jobs.total).toBe(count);
          expect(jobs.rows.flat().map(({ title }) => title)).toStrictEqual(
            Array.from(
              { length: Math.min(count, PAGE_SIZE) },
              (_, at) => `${slug} ${at}`
            )
          );
        }
      }).pipe(Effect.provide(NodeServices.layer))
  );
});
