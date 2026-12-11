import { Layer, Schema } from "effect";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { CompaniesPage } from "./features/companies/page.ts";
import { CompanyPage } from "./features/company/page.ts";
import { InvestorsPage } from "./features/investors/page.ts";
import { JobPage } from "./features/job/page.ts";
import { JobsPage } from "./features/jobs/page.ts";
import { LoadPrefs, NO_PREFS, Prefs, PrefsEvent, StorePrefs } from "./prefs.ts";
import { AppRoute, toggled } from "./routes.ts";
import { Heading } from "./ui/page.ts";

const AppMessage = UiSchema.TaggedEnum({
  ChangedPrefs: { event: PrefsEvent },
  ChangedRoute: { route: AppRoute },
  LoadedPrefs: Prefs.fields,
});

const changedPrefs = (event: typeof PrefsEvent.Type) =>
  AppMessage.ChangedPrefs({ event });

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
}).make({
  head: () => [
    Head.titleTemplate((title) => `${title} · Portfolio`),
    HtmlHead.lang("en"),
    HtmlHead.meta({
      content:
        "Every open job at the companies backed by top venture firms, in one fast list.",
      name: "description",
    }),
  ],
  init: ($) =>
    $.set({
      live: false,
      prefs: NO_PREFS,
      route: $.props.route,
      visit: 0,
    }).run(LoadPrefs.make({}).pipe(Command.map(AppMessage.LoadedPrefs))),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      AppMessage.ChangedRoute({ route })
    ),
  ],
  update: {
    ChangedPrefs: ($, { event }) => {
      const { hidden, saved } = $.model.prefs;
      const prefs = PrefsEvent.match(event, {
        ClearedHidden: () => ({ hidden: [], saved }),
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

    return h.div(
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
              tab(
                AppRoute.Jobs.href(),
                "Jobs",
                route._tag === "Jobs" || route._tag === "Job"
              ),
              tab(
                AppRoute.Companies.href(),
                "Companies",
                route._tag === "Companies" || route._tag === "Company"
              ),
              tab(
                AppRoute.Investors.href(),
                "Investors",
                route._tag === "Investors"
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
            props: { saved: prefs.saved, slug: params.slug },
          }),
        Investors: () => InvestorsPage(h, { key }),
        Job: ({ params }) =>
          JobPage(h, {
            key,
            onEmit: changedPrefs,
            props: { job: params.key, saved: prefs.saved },
          }),
        Jobs: (jobs) =>
          JobsPage(h, {
            key,
            onEmit: changedPrefs,
            props: { live, prefs, route: jobs, visit },
          }),
        NotFound: () =>
          h.main(
            Heading(
              h,
              "Page not found",
              h.a.attr("href", AppRoute.Jobs.href()).children("All jobs")
            )
          ),
      }),
      h.footer(
        "Jobs are read daily from each company's own job board. ",
        h.a.attr("href", AppRoute.Investors.href()).children("Sources")
      )
    );
  },
});

export const App = AppNoDeps.pipe(
  Component.provide(Layer.mergeAll(LoadPrefs.layer, StorePrefs.layer))
);
