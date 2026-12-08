import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetOverview } from "../../overview.ts";
import { AppRoute } from "../../routes.ts";
import { companyCount, counted } from "../../ui/format.ts";
import { Logo } from "../../ui/lists.ts";
import { Heading } from "../../ui/page.ts";

const InvestorsPageNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "InvestorsPage",
  queries: { overview: { args: () => ({}), query: GetOverview } },
}).make({
  head: () => [Head.title("Investors")],
  init: () => ({}),
  update: {},
  view: (h) => {
    const investors = AsyncResult.isSuccess(h.queries.overview)
      ? h.queries.overview.value.investors
      : [];
    return h.main(
      Heading(
        h,
        AsyncResult.isFailure(h.queries.overview)
          ? "Investors did not load"
          : "Investors"
      ),
      h.div.class("body").children(
        h.ol.class("rows").children(
          investors.map((investor) =>
            h.li
              .key(investor.slug)
              .class("row", "investor-row")
              .children(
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
                h.a
                  .class("over", "soft", "end", "portfolio")
                  .attrs({
                    href: investor.url,
                    rel: "noopener",
                    target: "_blank",
                  })
                  .children("Portfolio")
              )
          )
        )
      )
    );
  },
});

export const InvestorsPage = InvestorsPageNoDeps.pipe(
  Component.provide(GetOverview.layer)
);
