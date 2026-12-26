import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import {
  CompanyDetail,
  GROUPS_PER_PAGE,
  JobLinks,
  PAGE_SIZE,
} from "@portfolio/core/domain";
import { shardPath, shardRecord } from "@portfolio/core/ids";
import type { ShardFolder } from "@portfolio/core/ids";
import { SNAPSHOT_DIRECTORY, gunzip } from "@portfolio/core/snapshot";
import { Effect, FileSystem, Schema } from "effect";

import type { NormalizedJob } from "../src/normalize.ts";
import { writeSnapshot } from "../src/snapshot.ts";

const LARGEST = PAGE_SIZE + GROUPS_PER_PAGE + 1;

const addressOf = (title: string) => `https://jobs.example/${title}`;

const job = (title: string): NormalizedJob => ({
  fn: null,
  level: null,
  places: [],
  postedAtMillis: 0,
  role: title,
  salary: null,
  title,
  url: addressOf(title),
  workplace: "onsite",
});

const hiring = (count: number) => {
  const slug = `hires-${count}`;
  return {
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
  };
};

describe("writeSnapshot", () => {
  it.effect(
    "gives every company's page its own jobs, a page of them at most, counts them all and keeps the address of each",
    () =>
      Effect.gen(function* written() {
        const fs = yield* FileSystem.FileSystem;
        const root = yield* fs.makeTempDirectoryScoped();
        const counts = Array.from({ length: LARGEST }, (_, at) => at + 1);
        yield* writeSnapshot(root, {
          hour: 0,
          investors: [],
          logos: new Map(),
          results: counts.map(hiring),
        });
        const record = Effect.fnUntraced(function* record<A>(
          folder: ShardFolder,
          slug: string,
          schema: Schema.Codec<A, unknown>
        ) {
          const zipped = yield* fs.readFile(
            `${root}/${SNAPSHOT_DIRECTORY}/${shardPath(folder, slug)}`
          );
          const shard = yield* gunzip(new Uint8Array(zipped).buffer);
          return yield* Schema.decodeEffect(Schema.fromJsonString(schema))(
            shardRecord(new TextDecoder().decode(shard), slug) ?? ""
          );
        });
        for (const count of counts) {
          const slug = `hires-${count}`;
          const { jobs } = yield* record("companies", slug, CompanyDetail);
          const links = yield* record("links", slug, JobLinks);
          expect(Object.values(links).toSorted()).toStrictEqual(
            Array.from({ length: count }, (_, at) =>
              addressOf(`${slug} ${at}`)
            ).toSorted()
          );
          for (const { key, title, url } of jobs.rows.flat()) {
            expect([url, links[key]]).toStrictEqual([
              addressOf(title),
              addressOf(title),
            ]);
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
