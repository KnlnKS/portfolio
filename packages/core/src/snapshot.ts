import type { Schema } from "effect";
import { Effect } from "effect";

import { CompanyList, JobGroups, JobLinks } from "./domain.ts";
import { Overview } from "./jobs.ts";

const FORMAT = 9;

export const DATA_DIRECTORY = "data";
export const SNAPSHOT_DIRECTORY = `${DATA_DIRECTORY}/${FORMAT}`;
export const LOGO_DIRECTORY = "logos";

export const logoPath = (domain: string) => `${LOGO_DIRECTORY}/${domain}.webp`;

export const JOB_INDEX = "index.bin";
export const BROTLI_JOB_INDEX = "index.br.bin";
export const ENCODED_JOBS = "jobs.bin";
export const COMPANY_DIRECTORY = "companies.bin";

export interface SnapshotFile<A> {
  readonly path: string;
  readonly schema: Schema.Codec<A, unknown>;
}

export const linksOf = (slug: string) => ({
  path: `links/${encodeURIComponent(slug)}.json`,
  schema: JobLinks,
});

export const FIRST_JOBS = { path: "jobs.json", schema: JobGroups };
export const FIRST_COMPANIES = { path: "companies.json", schema: CompanyList };
export const OVERVIEW = { path: "overview.json", schema: Overview };

export const piped = (
  bytes:
    | ArrayBuffer
    | Uint8Array<ArrayBuffer>
    | ReadableStream<Uint8Array<ArrayBuffer>>,
  through: CompressionStream | DecompressionStream
) => {
  const source =
    bytes instanceof ReadableStream ? bytes : new Blob([bytes]).stream();
  return new Response(source.pipeThrough(through));
};

export const gzip = (bytes: Uint8Array<ArrayBuffer>) =>
  Effect.promise(() => piped(bytes, new CompressionStream("gzip")).bytes());

export const gunzip = (
  bytes: ArrayBuffer | ReadableStream<Uint8Array<ArrayBuffer>>
) =>
  Effect.tryPromise(() =>
    piped(bytes, new DecompressionStream("gzip")).arrayBuffer()
  );
