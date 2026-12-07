const SHARDS = 4096;

/** FNV-1a: a stable 32-bit id for a posting, independent of sync order. */
export const hash32 = (value: string) => {
  let hash = 0x81_1c_9d_c5;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ (value.codePointAt(index) ?? 0), 0x01_00_01_93);
  }
  return hash >>> 0;
};

export const jobKey = (companySlug: string, id: number) =>
  `${companySlug}/${id.toString(36)}`;

export const parseJobKey = (key: string) => {
  const slash = key.lastIndexOf("/");
  return {
    companySlug: key.slice(0, slash),
    id: Number.parseInt(key.slice(slash + 1), 36),
  };
};

/**
 * Detail records live in fixed shards, one `key<TAB>JSON` record per line, so
 * a page view downloads a few dozen records and parses exactly one.
 */
export const shardPath = (kind: "companies" | "jobs", id: number) =>
  `${kind}/${(id % SHARDS).toString(16).padStart(3, "0")}.txt`;

export const shardLine = (key: string, record: unknown) =>
  `\n${key}\t${JSON.stringify(record)}`;

export const shardRecord = (shard: string, key: string) => {
  const at = shard.indexOf(`\n${key}\t`);
  const start = at + key.length + 2;
  const end = shard.indexOf("\n", start);
  return at === -1
    ? undefined
    : shard.slice(start, end === -1 ? undefined : end);
};
export const slugify = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-+|-+$/gu, "");
