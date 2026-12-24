import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { reduce as derivedHead } from "effect/ui/html/HtmlHead";

import { CompaniesPage } from "./features/companies/page.ts";
import { CompanyPage } from "./features/company/page.ts";
import { JobsPage } from "./features/jobs/page.ts";
import { CurrentHour, RereadHour, hourLayer } from "./hour.ts";
import { LoadPrefs, NO_PREFS, Prefs, PrefsEvent, StorePrefs } from "./prefs.ts";
import { AppRoute, SITE, toggled } from "./routes.ts";
import { IconSprite } from "./ui/controls.ts";
import { Missing } from "./ui/page.ts";

const AppMessage = UiSchema.TaggedEnum({
  ChangedPrefs: { event: PrefsEvent },
  ChangedRoute: { route: AppRoute },
  LoadedPrefs: Prefs.fields,
});

const changedPrefs = (event: typeof PrefsEvent.Type) =>
  AppMessage.ChangedPrefs({ event });

const sharedAsTitled = derivedHead((below) => ({
  ...below,
  meta: [
    ...below.meta,
    ...below.meta.flatMap(({ content, name }) =>
      name === "description"
        ? [HtmlHead.meta({ content, property: "og:description" })]
        : []
    ),
    HtmlHead.meta({ content: below.title ?? "", property: "og:title" }),
  ],
}));

const AppNoDeps = Html.component({
  message: AppMessage,
  model: Schema.Struct({
    live: Schema.Boolean,
    prefs: Prefs,
    route: AppRoute,
    visit: Schema.Int,
  }),
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  queries: { hour: { args: () => ({}), query: CurrentHour } },
}).make({
  head: ({ model }) => [
    Head.titleTemplate((title) => `${title} · Portfolio`),
    HtmlHead.lang("en"),
    HtmlHead.meta({
      content:
        "Every open job at the companies backed by top venture firms, in one fast list.",
      name: "description",
    }),
    HtmlHead.meta({ content: `${SITE}/card.png`, property: "og:image" }),
    HtmlHead.meta({ content: "summary_large_image", name: "twitter:card" }),
    HtmlHead.meta({
      content: SITE + AppRoute.print(model.route),
      property: "og:url",
    }),
    sharedAsTitled,
  ],
  init: ($) =>
    $.set({
      live: false,
      prefs: NO_PREFS,
      route: $.props.route,
      visit: 0,
    })
      .run(LoadPrefs.make({}).pipe(Command.map(AppMessage.LoadedPrefs)))
      .run(RereadHour.make({}).pipe(Command.asNoop)),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      AppMessage.ChangedRoute({ route })
    ),
  ],
  update: {
    ChangedPrefs: ($, { event }) => {
      const { hidden, saved } = $.model.prefs;
      const prefs = PrefsEvent.match(event, {
        ToggledHidden: ({ key }) => ({ hidden: toggled(hidden, key), saved }),
        ToggledSaved: ({ key }) => ({ hidden, saved: toggled(saved, key) }),
      });
      return $.evolve({ prefs }).run(
        StorePrefs.make(prefs).pipe(Command.asNoop)
      );
    },
    ChangedRoute: ($, { route }) => {
      const next = $.evolve({ route, visit: $.model.visit + 1 });
      return AppRoute.printPath(route) === AppRoute.printPath($.model.route)
        ? next
        : next.viewTransition(["page"]);
    },
    LoadedPrefs: ($, prefs) => $.evolve({ live: true, prefs }),
  },
  view: (h, { live, prefs, route, visit }) => {
    const tab = (href: string, text: string, current: boolean) =>
      h.a
        .attrs({ "aria-current": current ? "page" : undefined, href })
        .children(text);
    const key = AppRoute.printPath(route);
    const hour = AsyncResult.getOrElse(h.queries.hour, () => null);

    return h.div(
      IconSprite(h),
      h.header
        .class("top")
        .children(
          h.a
            .class("brand")
            .attr("href", AppRoute.Jobs.href())
            .children("Portfolio"),
          h.nav
            .attr("aria-label", "Sections")
            .children(
              tab(AppRoute.Jobs.href(), "Jobs", route._tag === "Jobs"),
              tab(
                AppRoute.Companies.href(),
                "Companies",
                route._tag === "Companies" || route._tag === "Company"
              )
            )
        ),
      AppRoute.match(route, {
        Companies: (companies) =>
          CompaniesPage(h, { key, props: { live, route: companies } }),
        Company: ({ params }) =>
          CompanyPage(h, {
            key,
            onEmit: changedPrefs,
            props: { hour, live, saved: prefs.saved, slug: params.slug },
          }),
        Jobs: (jobs) =>
          JobsPage(h, {
            key,
            onEmit: changedPrefs,
            props: { hour, live, prefs, route: jobs, visit },
          }),
        NotFound: () =>
          h.main(
            Missing(h, {
              props: {
                href: AppRoute.Jobs.href(),
                instead: "All jobs",
                title: "Page not found",
              },
            })
          ),
      })
    );
  },
});

export const App = AppNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(hourLayer, LoadPrefs.layer, StorePrefs.layer)
  )
);
