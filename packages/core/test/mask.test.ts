import { describe, expect, it } from "@effect/vitest";

import {
  countBacked,
  investorMasks,
  investorSlugs,
  markBacked,
} from "../src/mask.ts";
import { between, upTo } from "./support.ts";

const named = (count: number) =>
  Array.from({ length: count }, (_, at) => ({ slug: `firm-${at}` }));

const picks = upTo(8, between(0, 80));
const slugsOf = (picked: readonly number[]) => picked.map((at) => `firm-${at}`);

describe("investor masks", () => {
  it.prop(
    "give back each row's known investors, in listing order, however many are listed",
    { count: between(0, 70), rows: upTo(6, picks) },
    ({ count, rows }) => {
      const investors = named(count);
      const masks = investorMasks(investors, rows.map(slugsOf));
      expect(
        rows.map((_, row) => investorSlugs(investors, masks, row))
      ).toStrictEqual(
        rows.map((picked) =>
          investors
            .map(({ slug }) => slug)
            .filter((slug) => slugsOf(picked).includes(slug))
        )
      );
    }
  );

  it.prop(
    "mark the rows that share a known investor with the ones asked for, and nothing when none is known",
    { asked: picks, count: between(0, 70), rows: upTo(6, picks) },
    ({ asked, count, rows }) => {
      const investors = named(count);
      const known = asked.filter((at) => at < count);
      expect(
        markBacked(
          investors,
          investorMasks(investors, rows.map(slugsOf)),
          slugsOf(asked)
        )
      ).toStrictEqual(
        known.length === 0
          ? undefined
          : Uint8Array.from(rows, (picked) =>
              Number(picked.some((at) => known.includes(at)))
            )
      );
    }
  );

  it.prop(
    "add up, for each investor, the amounts of the rows it backs",
    {
      amounts: upTo(6, between(0, 9)),
      count: between(0, 70),
      rows: upTo(6, picks),
    },
    ({ amounts, count, rows }) => {
      const investors = named(count);
      const held = rows.map((_, row) => amounts[row] ?? 0);
      expect(
        countBacked(
          investors,
          investorMasks(investors, rows.map(slugsOf)),
          Uint32Array.from(held)
        )
      ).toStrictEqual(
        Object.fromEntries(
          investors.map(({ slug }, at) => [
            slug,
            rows.reduce(
              (sum, picked, row) =>
                sum + (picked.includes(at) ? (held[row] ?? 0) : 0),
              0
            ),
          ])
        )
      );
    },
    { arbitrary: { runs: 500 } }
  );
});
