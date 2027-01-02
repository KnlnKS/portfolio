// @vitest-environment happy-dom -- ssr hydrates the server's markup in a document
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay, ssr } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { App } from "../src/app.ts";
import { Catalog } from "../src/catalog.ts";
import { Data } from "../src/data.ts";
import { AppRoute, SITE } from "../src/routes.ts";
import { found, site } from "./support.ts";

const overview = { investors: [], places: [] };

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
        record: (_key, schema) =>
          Schema.decodeEffect(schema)(detail).pipe(Effect.orDie),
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

const visiting = (url: string) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    Catalog.layerFirstPage.pipe(Layer.provide(served.layer)),
    served.layer
  ).pipe(Layer.provideMerge(TestHost.layer()));

describe("App", () => {
  it.effect.each(["saved", "hidden"])(
    "keeps the %s list selected without adding a filter chip",
    (only) =>
      Effect.gen(function* list() {
        const router = yield* Router.Router;
        const play = yield* HtmlPlay.make(App, { route: AppRoute.Jobs() });
        yield* router.navigate(`/?only=${only}&wp=remote`);
        yield* TestHost.settle;
        yield* play.click(
          HtmlLocator.role("button", { name: "Remove filter: Remote" })
        );
        expect(router.location().url).toBe(`/?only=${only}`);
        yield* play
          .expect(HtmlLocator.role("group", { name: "Filters in use" }))
          .toBeAbsent();
      }).pipe(Effect.provide(visiting("/")))
  );

  it.effect(
    "removes one value at a time and resets the page, even for an unknown place",
    () =>
      Effect.gen(function* removed() {
        const router = yield* Router.Router;
        const play = yield* HtmlPlay.make(App, { route: AppRoute.Jobs() });
        yield* router.navigate("/?loc=gone&page=3&wp=remote,hybrid&pay=150");
        yield* TestHost.settle;
        const drop = (name: string) =>
          play.click(
            HtmlLocator.role("button", { name: `Remove filter: ${name}` })
          );
        yield* drop("Remote");
        expect(router.location().url).toBe("/?loc=gone&pay=150&wp=hybrid");
        yield* drop("Gone");
        yield* drop("$150k minimum");
        expect(router.location().url).toBe("/?wp=hybrid");
        yield* drop("Hybrid");
        expect(router.location().url).toBe("/");
      }).pipe(Effect.provide(visiting("/")))
  );

  it.effect(
    "goes back one pick or one search at a time, and returns each tab to the search it was left with",
    () =>
      Effect.gen(function* kept() {
        const router = yield* Router.Router;
        const play = yield* HtmlPlay.make(App, { route: AppRoute.Jobs() });
        const click = (role: "button" | "checkbox", name: string) =>
          play.click(HtmlLocator.role(role, { name }));
        const follow = (name: string, href: string) =>
          play
            .expect(HtmlLocator.role("link", { name }))
            .toHaveAttribute("href", href)
            .pipe(
              Effect.andThen(router.navigate(href)),
              Effect.andThen(TestHost.settle)
            );
        const type = (value: string) =>
          play.type(HtmlLocator.role("searchbox"), value);

        yield* type("a");
        yield* type("ai");
        yield* click("button", "Workplace");
        yield* click("checkbox", "Remote0");
        yield* follow("Companies", "/companies");
        yield* type("bio");
        yield* follow("Jobs", "/?q=ai&wp=remote");
        yield* follow("Companies", "/companies?q=bio");

        const left: string[] = [];
        for (let step = 0; step < 6; step += 1) {
          yield* router.back;
          yield* TestHost.settle;
          left.push(router.location().url);
        }
        expect(left).toStrictEqual([
          "/?q=ai&wp=remote",
          "/companies?q=bio",
          "/companies",
          "/?q=ai&wp=remote",
          "/?q=ai",
          "/",
        ]);
      }).pipe(Effect.provide(visiting(AppRoute.Jobs.href())))
  );

  it.effect(
    "rewords a job's age from the browser's clock when it wakes, however long ago the page was rendered",
    () =>
      Effect.gen(function* woken() {
        const { container, html } = yield* ssr(App, Router.props(AppRoute), {
          budget: "5 hours",
        });
        expect(html).toContain("Just now");
        expect(ages(container)).toStrictEqual(["5 hours ago"]);
      }).pipe(Effect.provide(visiting(AppRoute.Jobs.href())))
  );
});
