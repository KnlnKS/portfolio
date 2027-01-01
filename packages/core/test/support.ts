import { Schema } from "effect";

export const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ maximum, minimum }));

export const upTo = <S extends Schema.Top>(most: number, item: S) =>
  Schema.Array(item).check(Schema.isMaxLength(most));

export const oneTo = <S extends Schema.Top>(most: number, item: S) =>
  Schema.Array(item).check(Schema.isBetweenLength(1, most));

export const investors = ["alpha", "beta", "gamma"].map((slug) => ({
  domain: `${slug}.vc`,
  logo: slug !== "beta",
  name: slug.toUpperCase(),
  slug,
}));

export const InvestorSlug = Schema.Literals([
  "alpha",
  "beta",
  "gamma",
  "nobody",
]);

export const backedBy = (picked: readonly string[]) =>
  investors.flatMap(({ slug }) => (picked.includes(slug) ? [slug] : []));

export const wordsOf = (query: string) =>
  query.toLowerCase().split(/\s+/u).filter(Boolean);

export const startsAWord = (text: string, word: string) =>
  wordsOf(text).some((own) => own.startsWith(word));

export const tallied = <A extends number | string, Row>(
  values: readonly A[],
  rows: readonly Row[],
  has: (row: Row, value: A) => boolean
) =>
  Object.fromEntries(
    values.map((value) => [value, rows.filter((row) => has(row, value)).length])
  );

export const withoutEach = <Q extends object>(
  matching: (query: Q) => readonly unknown[],
  query: Q,
  all: Q,
  fields: readonly (keyof Q)[]
) =>
  matching(query).length
    ? {}
    : Object.fromEntries(
        fields.flatMap((field) => {
          const total = matching({ ...query, [field]: all[field] }).length;
          return total ? [[field === "minSalary" ? "pay" : field, total]] : [];
        })
      );
