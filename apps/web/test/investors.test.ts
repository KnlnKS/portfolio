import { describe, expect, it } from "@effect/vitest";
import type { Overview } from "@portfolio/core/jobs";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { InvestorsPage } from "../src/features/investors/page.ts";
import { AppRoute } from "../src/routes.ts";

const firm = (
  slug: string,
  companies: readonly number[],
  jobs: readonly number[]
) => ({
  companies,
  domain: `${slug}.vc`,
  jobs,
  name: slug.toUpperCase(),
  slug,
  url: `https://${slug}.vc`,
});

const overview: Overview = {
  companies: [4, 9, 0, 1, 3],
  investors: [
    firm("sequoia", [1, 5, 0, 0, 2], [0, 40, 0, 0, 7]),
    firm("khosla", [3, 4, 0, 1, 0], [9, 12, 0, 0, 0]),
    firm("accel", [0, 2, 0, 0, 1], [0, 3, 0, 0, 1]),
  ],
  meta: { currencies: [], investors: [], places: [], syncedAt: "" },
};

describe("InvestorsPage", () => {
  it.effect(
    "lists A to Z the investors with a company in the status picked, counted within it, and keeps the status in their links",
    () =>
      Effect.gen(function* picked() {
        const scene = yield* HtmlScene.make(InvestorsPage, {
          live: true,
          route: AppRoute.Investors({ search: { status: "acquired" } }),
        });
        scene.loaded("overview", overview);
        expect(
          scene
            .all(Locator.className("row"))
            .map((row) =>
              Locator.all(row, Locator.tag("a")).map((link) => [
                Locator.textOf(link),
                link.attrs?.href,
              ])
            )
        ).toStrictEqual([
          [
            ["ACCEL", "/?inv=accel&status=acquired"],
            ["1 company", "/companies?inv=accel&status=acquired"],
            ["Website", "https://accel.vc"],
          ],
          [
            ["SEQUOIA", "/?inv=sequoia&status=acquired"],
            ["2 companies", "/companies?inv=sequoia&status=acquired"],
            ["Website", "https://sequoia.vc"],
          ],
        ]);
      })
  );
});
