export const SHARDS = 2048;

export type ShardFolder = "companies" | "links";

export const hash32 = (value: string) => {
  let hash = 0x81_1c_9d_c5;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ (value.codePointAt(index) ?? 0), 0x01_00_01_93);
  }
  return hash >>> 0;
};

export const jobKey = (companySlug: string, id: number) =>
  `${companySlug}-${id.toString(36)}`;

export const requisitionKey = (slug: string, id: string) => `${slug}:${id}`;
export const companyOfRequisition = (key: string) =>
  key.slice(0, key.indexOf(":"));

export const companyOfKey = (key: string) => key.slice(0, key.lastIndexOf("-"));

export const shardFile = (folder: ShardFolder, shard: number) =>
  `${folder}/${shard.toString(16).padStart(4, "0")}.bin`;

export const shardNumber = (key: string) => hash32(key) % SHARDS;

export const shardPath = (folder: ShardFolder, key: string) =>
  shardFile(folder, shardNumber(key));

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
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-+|-+$/gu, "");
