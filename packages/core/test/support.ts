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
  url: `https://${slug}.vc`,
}));

export const InvestorSlug = Schema.Literals([
  "alpha",
  "beta",
  "gamma",
  "nobody",
]);

export const backedBy = (picked: readonly string[]) =>
  investors.flatMap(({ slug }) => (picked.includes(slug) ? [slug] : []));
