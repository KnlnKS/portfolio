import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetOverview } from "../../overview.ts";
import { AppRoute } from "../../routes.ts";
import { count } from "../../views.ts";

const InvestorsPageNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "InvestorsPage",
  queries: { overview: { args: () => ({}), query: GetOverview } },
}).make({
  head: () => [Head.title("Investors")],
  init: () => ({}),
  update: {},
  view: (h) =>
    AsyncResult.match(h.queries.overview, {
      onFailure: () => h.p.class("note").children("Investors did not load."),
      onInitial: () => h.p.class("note").children("Loading…"),
      onSuccess: ({ value }) =>
        h.section(
          h.p
            .class("note")
            .children(`${value.investors.length} investors' portfolios`),
          h.ol.class("rows").children(
            value.investors.map((investor) =>
              h.li
                .key(investor.slug)
                .class("row", "investor-row")
                .children(
                  h.a
                    .class("title")
                    .attr(
                      "href",
                      AppRoute.Jobs.href({ search: { inv: investor.slug } })
                    )
                    .children(investor.name),
                  h.a
                    .class("plain")
                    .attr(
                      "href",
                      AppRoute.Companies.href({
                        search: { inv: investor.slug },
                      })
                    )
                    .children(`${count(investor.companies)} companies`),
                  h.span.class("age").children(`${count(investor.jobs)} jobs`),
                  h.a
                    .class("plain")
                    .attrs({
                      href: investor.url,
                      rel: "noopener",
                      target: "_blank",
                    })
                    .children("Portfolio ↗")
                )
            )
          )
        ),
    }),
});

export const InvestorsPage = InvestorsPageNoDeps.pipe(
  Component.provide(GetOverview.layer)
);
