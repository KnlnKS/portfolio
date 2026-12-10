import { describe, expect, it } from "@effect/vitest";
import { between, oneTo, upTo } from "@portfolio/core/test/support";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import {
  Pager,
  mixedIn,
  tickedIn,
  toggledIn,
  uniqueName,
} from "../src/ui/controls.ts";
import { ago, counted } from "../src/ui/format.ts";

const UNIT_DAYS = new Map([
  ["day", 1],
  ["week", 7],
  ["month", 30],
]);

const spanOf = (label: string) => {
  if (label === "Today" || label === "Yesterday") {
    return { amount: label === "Today" ? 0 : 1, unit: 1, worded: true };
  }
  const [, amount, unit = ""] =
    /^(\d+) (day|week|month)s ago$/u.exec(label) ?? [];
  return {
    amount: Number(amount),
    unit: UNIT_DAYS.get(unit) ?? Number.NaN,
    worded: false,
  };
};

const daysSaid = (days: number) => {
  const { amount, unit } = spanOf(ago(days));
  return amount * unit;
};

describe("ago", () => {
  it.prop(
    "counts whole units, at least two of any it numbers, and never overstates",
    { days: between(0, 4000) },
    ({ days }) => {
      const { amount, unit, worded } = spanOf(ago(days));
      expect(amount * unit).toBeLessThanOrEqual(days);
      expect(days).toBeLessThan((amount + 1) * unit);
      expect(worded || amount >= 2).toBe(true);
    }
  );

  it("never makes an older job read as newer", () => {
    const said = Array.from({ length: 4000 }, (_, days) => daysSaid(days));
    expect(said).toStrictEqual(said.toSorted((one, other) => one - other));
  });
});

describe("counted", () => {
  it.prop(
    "writes the number back readably and the noun in the singular only for one",
    { value: between(0, 5_000_000) },
    ({ value }) => {
      const [digits, noun] = counted(value, "job").split(" ");
      expect(Number(digits?.replaceAll(",", ""))).toBe(value);
      expect(noun).toBe(value === 1 ? "job" : "jobs");
    }
  );
});

const WalkMessage = UiSchema.TaggedEnum({ Went: { page: Schema.Int } });

const Walk = Html.component({
  message: WalkMessage,
  model: Schema.Struct({ page: Schema.Int }),
  name: "Walk",
  props: Schema.Struct({ size: Schema.Int, total: Schema.Int }),
}).make({
  init: () => ({ page: 1 }),
  update: { Went: ($, { page }) => $.evolve({ page }) },
  view: (h, { page }) =>
    Pager(
      h,
      page,
      h.props.total,
      h.props.size,
      (total) => counted(total, "item"),
      (to) => WalkMessage.Went({ page: to })
    ),
});

const previous = HtmlLocator.role("button", { name: "Previous" });
const next = HtmlLocator.role("button", { name: "Next" });

describe("Pager", () => {
  it.effect.prop(
    "walks every item once, in order, and stops at both ends",
    { size: between(1, 7), total: between(0, 40) },
    Effect.fnUntraced(function* walk({ size, total }) {
      const scene = yield* HtmlScene.make(Walk, { size, total });
      const items = Array.from({ length: total }, (_, at) => at + 1);
      const pages = Array.from(
        { length: Math.max(1, Math.ceil(total / size)) },
        (_, at) => items.slice(at * size, (at + 1) * size)
      );
      for (const [at, page] of pages.entries()) {
        scene
          .expect(Locator.tag("span"))
          .toHaveText(
            total === 0
              ? ""
              : `${page[0]}–${page.at(-1)} of ${counted(total, "item")}`
          )
          .expect(previous)
          .toBeDisabled(at === 0)
          .expect(next)
          .toBeDisabled(at === pages.length - 1);
        if (at < pages.length - 1) {
          scene.click(next);
        }
      }
    })
  );
});

const treeOf = (parents: readonly number[]) =>
  parents.map((parent, at) => ({
    name: `${at}`,
    parent: Math.min(parent, at - 1),
    slug: `${at}`,
  }));

describe("toggledIn", () => {
  it.prop(
    "flips what was clicked and everything under it, leaves every other leaf alone, and keeps the fewest picks that say so",
    {
      clicks: upTo(8, between(0, 11)),
      parents: oneTo(12, between(-1, 11)),
    },
    ({ clicks, parents }) => {
      const tree = treeOf(parents);
      const under = (at: number, row: number): boolean =>
        row >= 0 && (row === at || under(at, tree[row]?.parent ?? -1));
      const children = (at: number) =>
        tree.flatMap(({ parent }, row) => (parent === at ? [row] : []));
      const leaves = tree.flatMap((_, at) =>
        children(at).length === 0 ? [at] : []
      );
      const clicked = (picked: readonly string[], at: number) => {
        const before = tickedIn(tree, picked);
        const after = toggledIn(tree, picked, at);
        const now = tickedIn(tree, after);
        expect(now[at]).toBe(before[at] === 1 ? 0 : 1);
        for (const leaf of leaves) {
          expect(now[leaf]).toBe(under(at, leaf) ? now[at] : before[leaf]);
        }
        for (const [node, { parent }] of tree.entries()) {
          const kids = children(node);
          expect(after.includes(`${node}`) && now[parent] === 1).toBe(false);
          expect(
            kids.length > 0 && kids.every((kid) => after.includes(`${kid}`))
          ).toBe(false);
        }
        return after;
      };
      let picked: readonly string[] = [];
      for (const at of clicks.filter((click) => click < tree.length)) {
        picked = clicked(picked, at);
      }
    },
    { arbitrary: { runs: 500 } }
  );
});

describe("mixedIn", () => {
  it.prop(
    "marks exactly the unticked rows with something ticked somewhere under them",
    {
      parents: oneTo(12, between(-1, 11)),
      picks: upTo(4, between(0, 11)),
    },
    ({ parents, picks }) => {
      const tree = treeOf(parents);
      const ticked = tickedIn(
        tree,
        picks.map((pick) => `${pick}`)
      );
      const under = (at: number, row: number): boolean =>
        row >= 0 && (row === at || under(at, tree[row]?.parent ?? -1));
      const mixed = mixedIn(tree, ticked);
      for (const at of tree.keys()) {
        expect(mixed[at] === 1).toBe(
          ticked[at] !== 1 &&
            tree.some(
              (_, row) => row !== at && under(at, row) && ticked[row] === 1
            )
        );
      }
    },
    { arbitrary: { runs: 500 } }
  );
});

describe("uniqueName", () => {
  it("names a row by its parent only when another row shares its name", () => {
    const list = [
      { name: "Americas", parent: -1, slug: "americas" },
      { name: "United States", parent: 0, slug: "united-states" },
      { name: "More cities", parent: 1, slug: "united-states.more" },
      { name: "Canada", parent: 0, slug: "canada" },
      { name: "Toronto", parent: 3, slug: "toronto" },
      { name: "More cities", parent: 3, slug: "canada.more" },
    ];
    expect(list.map((_, at) => uniqueName(list, at))).toStrictEqual([
      "Americas",
      "United States",
      "More cities (United States)",
      "Canada",
      "Toronto",
      "More cities (Canada)",
    ]);
  });
});
