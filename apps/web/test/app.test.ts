// @vitest-environment happy-dom -- ssr hydrates the server's markup in a document
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Router } from "effect/ui";
import { ssr } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { App } from "../src/app.ts";
import { Catalog } from "../src/catalog.ts";
import { Data } from "../src/data.ts";
import { AppRoute, SITE } from "../src/routes.ts";
import { found, site } from "./support.ts";

const overview = { currencies: [], investors: [], places: [], syncedAt: "" };

const served = site({
  "jobs.json": JSON.stringify(found),
  "overview.json": JSON.stringify(overview),
});

const ages = (container: Element) =>
  [...container.querySelectorAll(".age")].map((age) => age.textContent);

const RAMP = {
  description: "Spend management",
  domain: "ramp.com",
  investors: [],
  jobs: 1,
  logo: true,
  name: "Ramp",
  slug: "ramp",
  status: "private",
};

const sharedAs = Effect.fnUntraced(function* sharedAs(company: typeof RAMP) {
  const url = AppRoute.Company.href({ params: { slug: company.slug } });
  const detail = {
    company,
    describedBy: "",
    investors: [],
    jobs: { rows: [], total: 0 },
  };
  const data = Layer.effect(
    Data,
    Effect.map(Data, (reads) =>
      Data.of({
        ...reads,
        record: (_, schema) =>
          Schema.decodeUnknownEffect(schema)(detail).pipe(Effect.orDie),
      })
    )
  ).pipe(Layer.provide(served.layer));
  const { head } = yield* ssr(App, Router.props(AppRoute), {
    budget: "5 seconds",
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Router.memory({ routes: AppRoute, url }),
        Catalog.layerFirstPage.pipe(Layer.provide(data)),
        data
      ).pipe(Layer.provideMerge(TestHost.layer()))
    )
  );
  return Object.fromEntries(
    head.meta.map(({ content, name, property }): [string, string] => [
      property ?? name ?? "",
      content,
    ])
  );
});

describe("a shared link", () => {
  it.effect(
    "shows a company under its own name, words and logo, and under the site's words and card where it has neither",
    () =>
      Effect.gen(function* shared() {
        expect(yield* sharedAs(RAMP)).toStrictEqual({
          description: "Spend management",
          "og:description": "Spend management",
          "og:image": `${SITE}/logos/ramp.com.webp`,
          "og:title": "Ramp · Portfolio",
          "og:url": `${SITE}/companies/ramp`,
          "twitter:card": "summary",
        });
        const bare = yield* sharedAs({ ...RAMP, description: "", logo: false });
        expect(bare).toMatchObject({
          "og:description": bare.description,
          "og:image": `${SITE}/card.png`,
          "og:title": "Ramp · Portfolio",
          "twitter:card": "summary_large_image",
        });
        expect(bare.description).toContain("venture");
      })
  );
});

describe("App", () => {
  it.effect(
    "rewords a job's age from the browser's clock when it wakes, however long ago the page was rendered",
    () =>
      Effect.gen(function* woken() {
        const { container, html } = yield* ssr(App, Router.props(AppRoute), {
          budget: "5 hours",
        });
        expect(html).toContain("Just now");
        expect(ages(container)).toStrictEqual(["5 hours ago"]);
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            Router.memory({ routes: AppRoute, url: AppRoute.Jobs.href() }),
            Catalog.layerFirstPage.pipe(Layer.provide(served.layer)),
            served.layer
          ).pipe(Layer.provideMerge(TestHost.layer()))
        )
      )
  );
});
