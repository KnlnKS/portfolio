// @vitest-environment happy-dom -- ssr hydrates the server's markup in a document
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Router } from "effect/ui";
import { ssr } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { App } from "../src/app.ts";
import { Catalog } from "../src/catalog.ts";
import { AppRoute } from "../src/routes.ts";
import { found, site } from "./support.ts";

const overview = { currencies: [], investors: [], places: [], syncedAt: "" };

const served = site({
  "jobs.json": JSON.stringify(found),
  "overview.json": JSON.stringify(overview),
});

const ages = (container: Element) =>
  [...container.querySelectorAll(".age")].map((age) => age.textContent);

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
