import { describe, expect, it } from "@effect/vitest";
import { between, oneTo, upTo } from "@portfolio/core/test/support";
import { byName, searchable } from "@portfolio/core/text";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { cycled } from "../src/routes.ts";
import { Pager } from "../src/ui/controls.ts";
import { ago, counted } from "../src/ui/format.ts";
import {
  Menu,
  alphabetical,
  flat,
  mixedIn,
  tickedIn,
  toggledIn,
  uniqueName,
} from "../src/ui/menu.ts";

const UNIT_HOURS = new Map([
  ["hour", 1],
  ["day", 24],
  ["week", 168],
  ["month", 720],
]);

const spanOf = (label: string) => {
  if (label === "Just now" || label === "Yesterday") {
    return {
      amount: label === "Just now" ? 0 : 1,
      unit: label === "Just now" ? 1 : 24,
      worded: true,
    };
  }
  const [, amount, unit = ""] =
    /^(\d+) (hour|day|week|month)s? ago$/u.exec(label) ?? [];
  return {
    amount: Number(amount),
    unit: UNIT_HOURS.get(unit) ?? Number.NaN,
    worded: amount === "1" && unit === "hour",
  };
};

const hoursSaid = (hours: number) => {
  const { amount, unit } = spanOf(ago(hours));
  return amount * unit;
};

describe("ago", () => {
  it.prop(
    "counts whole units, at least two of any it numbers, and never overstates",
    { hours: between(0, 96_000) },
    ({ hours }) => {
      const { amount, unit, worded } = spanOf(ago(hours));
      expect(amount * unit).toBeLessThanOrEqual(hours);
      expect(hours).toBeLessThan((amount + 1) * unit);
      expect(worded || amount >= 2).toBe(true);
    }
  );

  it("never makes an older job read as newer", () => {
    const said = Array.from({ length: 96_000 }, (_, hours) => hoursSaid(hours));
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

describe("alphabetical", () => {
  it.prop(
    "orders options by name and keeps each count with its own option",
    {
      rows: upTo(
        12,
        Schema.Struct({
          count: between(0, 9),
          name: Schema.Literals(["a16z", "Accel", "accel", "8VC", "Zeev", "Ñ"]),
        })
      ),
    },
    ({ rows }) => {
      const options = rows.map(({ name }, at) => ({ name, slug: `${at}` }));
      const sorted = alphabetical(
        options,
        rows.map(({ count }) => count)
      );
      expect(sorted.map(({ name }) => name)).toStrictEqual(
        rows.map(({ name }) => name).toSorted(byName)
      );
      for (const { count, slug } of sorted) {
        expect(count).toBe(rows[Number(slug)]?.count);
      }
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
    { size: between(1, 7), total: between(1, 40) },
    Effect.fnUntraced(function* walk({ size, total }) {
      const scene = yield* HtmlScene.make(Walk, { size, total });
      const items = Array.from({ length: total }, (_, at) => at + 1);
      const pages = Array.from({ length: Math.ceil(total / size) }, (_, at) =>
        items.slice(at * size, (at + 1) * size)
      );
      for (const [at, page] of pages.entries()) {
        scene
          .expect(Locator.tag("span"))
          .toHaveText(`${page[0]}–${page.at(-1)} of ${counted(total, "item")}`)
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

describe("cycled", () => {
  it("includes a choice, then excludes it, then drops it, leaving the others where they were", () => {
    const included = cycled(["b", "-c"], "a");
    const excluded = cycled(included, "a");
    expect([included, excluded, cycled(excluded, "a")]).toStrictEqual([
      ["b", "-c", "a"],
      ["b", "-c", "-a"],
      ["b", "-c"],
    ]);
  });
});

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

const PLACES = [
  "Barcelona",
  "London",
  "Long Beach",
  "New York",
  "San Francisco",
  "São Paulo",
  "South San Francisco",
  "York",
] as const;

describe("Menu", () => {
  it.effect.prop(
    "draws, once live and while its filter is empty, exactly the rows whose every ancestor is open",
    {
      clicks: upTo(8, between(0, 11)),
      live: Schema.Boolean,
      parents: oneTo(12, between(-1, 11)),
    },
    Effect.fnUntraced(function* folded({ clicks, live, parents }) {
      const tree = treeOf(parents);
      const scene = yield* HtmlScene.make(Menu, {
        excludes: false,
        list: tree,
        live,
        picked: [],
        search: false,
        title: "Location",
      });
      const opened = new Set<number>();
      const open = (row: number): boolean =>
        live && (row < 0 || (opened.has(row) && open(tree[row]?.parent ?? -1)));
      for (const click of clicks) {
        const fold = Locator.attr("aria-label", `Inside ${click}`);
        if (scene.query(fold)) {
          scene.click(fold);
          if (!opened.delete(click)) {
            opened.add(click);
          }
        }
        expect(
          scene.all(Locator.attr("role", "checkbox")).map(Locator.textOf)
        ).toStrictEqual(
          tree.flatMap(({ name, parent }) => (open(parent) ? [name] : []))
        );
      }
    }),
    { arbitrary: { runs: 500 } }
  );

  it.effect.prop(
    "lists, while its filter holds text, exactly the choices with a word the text starts",
    {
      names: oneTo(8, Schema.Literals(PLACES)),
      text: Schema.Literals(["lon", "new y", "o", "san", "sao", "york", "zz"]),
    },
    Effect.fnUntraced(function* filtered({ names, text }) {
      const places = [...new Set(names)];
      const scene = yield* HtmlScene.make(Menu, {
        excludes: false,
        list: flat(places.map((name) => ({ name, slug: name }))),
        live: true,
        picked: [],
        search: true,
        title: "Location",
      });
      const matching = places.filter((name) =>
        searchable(name)
          .split(" ")
          .some((_, at, words) => words.slice(at).join(" ").startsWith(text))
      );
      scene.type(Locator.tag("input"), text);
      expect(
        scene.all(Locator.attr("role", "checkbox")).map(Locator.textOf)
      ).toStrictEqual(matching);
    })
  );
});
