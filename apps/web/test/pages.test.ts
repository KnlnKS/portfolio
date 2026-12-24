import { describe, expect, it } from "@effect/vitest";
import { shardPath } from "@portfolio/core/ids";
import { gzip } from "@portfolio/core/snapshot";
import { ROOT } from "@portfolio/core/tree";
import { Effect, Layer } from "effect";
import { Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";

import { App } from "../src/app.ts";
import { Catalog } from "../src/catalog.ts";
import { AppRoute } from "../src/routes.ts";
import { statusOf } from "../src/ui/page.ts";
import { found, site } from "./support.ts";

const overview = {
  currencies: [],
  investors: [
    {
      domain: "sequoiacap.com",
      logo: false,
      name: "Sequoia",
      slug: "sequoia",
      url: "https://sequoiacap.com",
    },
  ],
  places: [{ name: "London", parent: ROOT, slug: "london" }],
  syncedAt: "",
};

const answered = Effect.fnUntraced(function* answered(url: string) {
  const served = site({
    [shardPath("nobody")]: yield* gzip(new Uint8Array()),
    "jobs.json": JSON.stringify(found),
    "overview.json": JSON.stringify(overview),
  });
  const rendered = yield* HtmlServer.renderToHtml(
    App,
    Router.props(AppRoute)
  ).pipe(
    Effect.provide([
      Router.static({ routes: AppRoute, url }),
      Catalog.layerFirstPage.pipe(Layer.provide(served.layer)),
      served.layer,
    ])
  );
  const [, title] = /<title[^>]*>(?<title>[^<]*)</u.exec(rendered.head) ?? [];
  return [statusOf(rendered), title];
});

describe("a page", () => {
  it.effect.each([
    ["/", 200, "Jobs at venture-backed companies"],
    ["/?fn=design&pay=200&wp=remote", 200, "Remote, Design, $200k+"],
    ["/?inv=sequoia&loc=london&q=designer", 200, "designer, London, Sequoia"],
    ["/?inv=-sequoia&level=senior", 200, "not Sequoia, Senior"],
    ["/?days=5&fn=astrology", 200, "Jobs at venture-backed companies"],
    ["/?q=noindex", 200, "noindex"],
    ["/companies/nobody", 404, "No such company"],
    ["/nowhere", 404, "Page not found"],
  ] as const)(
    "is titled by the filters it applies, and is a 404 when there is nothing there: %s",
    ([url, status, title]) =>
      Effect.map(answered(url), (answer) => {
        expect(answer).toStrictEqual([status, `${title} · Portfolio`]);
      })
  );
});
