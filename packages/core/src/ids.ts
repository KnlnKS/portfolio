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

/** Descriptions live in fixed shards so one page view loads ~25 jobs, not all. */
export const shardPath = (id: number) =>
  `jobs/${(id % SHARDS).toString(16).padStart(3, "0")}.json`;

export const slugify = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-+|-+$/gu, "");
