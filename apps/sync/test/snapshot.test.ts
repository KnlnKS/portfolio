import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import {
  CompanyDetail,
  GROUPS_PER_PAGE,
  JobLinks,
  PAGE_SIZE,
} from "@portfolio/core/domain";
import { SHARDS, shardPath, shardRecord } from "@portfolio/core/ids";
import type { ShardFolder } from "@portfolio/core/ids";
import {
  FIRST_JOBS,
  SNAPSHOT_DIRECTORY,
  gunzip,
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
        for (const folder of ["companies", "links"]) {
          expect(yield* fs.readDirectory(`${data}/${folder}`)).toHaveLength(
            SHARDS
          );
        }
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
        const record = Effect.fnUntraced(function* record<A>(
          folder: ShardFolder,
          slug: string,
          schema: Schema.Codec<A, unknown>
        ) {
          const zipped = yield* fs.readFile(
            `${data}/${shardPath(folder, slug)}`
          );
          const shard = yield* gunzip(new Uint8Array(zipped).buffer);
          return yield* Schema.decodeEffect(Schema.fromJsonString(schema))(
            shardRecord(new TextDecoder().decode(shard), slug) ?? ""
          );
        });
        const { jobs: page } = yield* record(
          "companies",
          "various-locations",
          CompanyDetail
        );
        expect(page.total).toBe(PAGE_SIZE + 2);
        expect(page.rows).toHaveLength(PAGE_SIZE);
        expect(page.rows[0]).toStrictEqual(first.groups[0]?.rows[0]);
        for (const count of counts) {
          const slug = `hires-${count}`;
          const { jobs } = yield* record("companies", slug, CompanyDetail);
          const links = yield* record("links", slug, JobLinks);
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
