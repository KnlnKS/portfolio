import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { Pager } from "../src/ui/controls.ts";
import { ago, companyCount, counted } from "../src/ui/format.ts";

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ maximum, minimum }));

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
    Pager(h, page, h.props.total, h.props.size, (to) =>
      WalkMessage.Went({ page: to })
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
              : `${page[0]}–${page.at(-1)} of ${companyCount(total)}`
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
