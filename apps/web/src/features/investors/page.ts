import { Array, Order, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetOverview, listedIn } from "../../overview.ts";
import { AppRoute } from "../../routes.ts";
import { ExternalLink, Logo } from "../../ui/controls.ts";
import { companyCount, counted } from "../../ui/format.ts";
import { Rows } from "../../ui/lists.ts";
import { Heading } from "../../ui/page.ts";

const byName = Order.mapInput(Order.String, (investor: { name: string }) =>
  investor.name.toLowerCase()
);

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
    h.main(
      Heading(
        h,
        AsyncResult.isFailure(h.queries.overview)
          ? "Investors did not load"
          : "Investors",
        AsyncResult.isSuccess(h.queries.overview) &&
          `${counted(h.queries.overview.value.investors.length, "firm")}, read daily`
      ),
      h.div.class("body").children(
        Rows(
          h,
          "investor",
          Array.sort(
            listedIn(h.queries.overview, (loaded) => loaded.investors),
            byName
          ),
          (investor) => investor.slug,
          (investor) => [
            Logo(h, investor.domain, 32),
            h.a
              .class("title")
              .attr(
                "href",
                AppRoute.Jobs.href({ search: { inv: investor.slug } })
              )
              .children(investor.name),
            h.a
              .class("over", "soft", "end")
              .attr(
                "href",
                AppRoute.Companies.href({ search: { inv: investor.slug } })
              )
              .children(companyCount(investor.companies)),
            h.span.class("end").children(counted(investor.jobs, "job")),
            ExternalLink(h, investor.url, "Website", "over", "soft", "end"),
          ]
        )
      )
    ),
});

export const InvestorsPage = InvestorsPageNoDeps.pipe(
  Component.provide(GetOverview.layer)
);
