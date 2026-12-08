import type { Schema } from "effect";
import { Effect } from "effect";

import { CompanyRow, JobRow, paged } from "./domain.ts";
import { Overview } from "./jobs.ts";

export const SNAPSHOT_DIRECTORY = "data";

export const JOB_INDEX = "index.bin";
export const COMPANY_DIRECTORY = "companies.bin";

export interface SnapshotFile<A> {
  readonly path: string;
  readonly schema: Schema.Codec<A, unknown>;
}

const file = <A>(
  path: string,
  schema: Schema.Codec<A, unknown>
): SnapshotFile<A> => ({ path, schema });

export const FIRST_JOBS = file("jobs.json", paged(JobRow));
export const FIRST_COMPANIES = file("companies.json", paged(CompanyRow));
export const OVERVIEW = file("overview.json", Overview);

export const piped = (
  bytes: ArrayBuffer | Uint8Array<ArrayBuffer>,
  through: CompressionStream | DecompressionStream
) => new Response(new Blob([bytes]).stream().pipeThrough(through));

export const gzip = (bytes: Uint8Array<ArrayBuffer>) =>
  Effect.promise(() => piped(bytes, new CompressionStream("gzip")).bytes());

export const gunzip = (bytes: ArrayBuffer) =>
  Effect.tryPromise(() =>
    piped(bytes, new DecompressionStream("gzip")).arrayBuffer()
  );
