import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import {
  CompanyDetail,
  GROUPS_PER_PAGE,
  PAGE_SIZE,
} from "@portfolio/core/domain";
import { shardPath, shardRecord } from "@portfolio/core/ids";
import { gunzip } from "@portfolio/core/snapshot";
import { Effect, FileSystem, Schema } from "effect";

import type { NormalizedJob } from "../src/normalize.ts";
import { writeSnapshot } from "../src/snapshot.ts";

const LARGEST = PAGE_SIZE + GROUPS_PER_PAGE + 1;

const job = (posting: string): NormalizedJob => ({
  fn: null,
  level: null,
  places: [],
  posting,
  postedAtMillis: 0,
  role: posting,
  salary: null,
  title: posting,
  url: "",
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

const decode = Schema.decodeEffect(Schema.fromJsonString(CompanyDetail));

describe("writeSnapshot", () => {
  it.effect(
    "gives every company's page its own jobs, a page of them at most, and counts them all",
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
        for (const count of counts) {
          const slug = `hires-${count}`;
          const zipped = yield* fs.readFile(`${root}/data/${shardPath(slug)}`);
          const shard = yield* gunzip(new Uint8Array(zipped).buffer);
          const { jobs } = yield* decode(
            shardRecord(new TextDecoder().decode(shard), slug) ?? ""
          );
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
