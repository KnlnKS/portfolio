import { ALL_COMPANIES } from "@portfolio/core/companies";
import type { CompanyRow } from "@portfolio/core/domain";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { answerable } from "../../catalog.ts";
import { GetOverview } from "../../overview.ts";
import {
  AppRoute,
  COMPANY_FILTERS,
  CompaniesRoute,
  goToPage,
  setFilter,
} from "../../routes.ts";
import { Check, Favicon, Menu, Pager, count, titled } from "../../views.ts";
import { SearchCompanies, toCompanyQuery } from "./query.ts";

const CompaniesMessage = UiSchema.TaggedEnum({
  ChangedFilter: {
    name: Schema.Literals(COMPANY_FILTERS),
    value: Schema.String,
  },
  ClickedPage: { page: Schema.Int },
});

const set =
  (name: (typeof COMPANY_FILTERS)[number]) =>
  ({ value }: { readonly value: string }) =>
    CompaniesMessage.ChangedFilter({ name, value });

const CompanyList = <M>(h: Html.H<M>, rows: readonly CompanyRow[]) =>
  h.ol.class("rows").children(
    rows.map((row) =>
      h.li
        .key(row.slug)
        .class("row", "company-row")
        .children(
          Favicon(h, row.domain),
          h.a
            .class("title")
            .attr("href", AppRoute.Company.href({ params: { slug: row.slug } }))
            .children(row.name),
          h.span.class("about").children(row.description),
          h.span.class("status").children(titled(row.status ?? "")),
          h.span
            .class("age")
            .children(row.jobs > 0 && `${count(row.jobs)} jobs`)
        )
    )
  );

const CompaniesPageNoDeps = Html.component({
  message: CompaniesMessage,
  model: Schema.Struct({}),
  name: "CompaniesPage",
  props: Schema.Struct({ live: Schema.Boolean, route: CompaniesRoute }),
  queries: {
    companies: {
      args: ({ props: { live, route } }) =>
        answerable(live, toCompanyQuery(route.search), ALL_COMPANIES),
      query: SearchCompanies,
    },
    overview: { args: () => ({}), query: GetOverview },
  },
}).make({
  head: () => [Head.title("Companies")],
  init: () => ({}),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
    ClickedPage: ($, { page }) => $.run(goToPage($.props.route, page)),
  },
  view: (h) => {
    const { search } = h.props.route;
    const investors = AsyncResult.isSuccess(h.queries.overview)
      ? h.queries.overview.value.investors
      : [];
    return h.section(
      h.div
        .class("filters")
        .attr("role", "search")
        .children(
          h.input
            .class("q")
            .attrs({
              "aria-label": "Search companies",
              placeholder: "Search companies",
              type: "search",
            })
            .value(search.q ?? "")
            .on("input", set("q")),
          Menu(
            h,
            "Investor",
            investors.map(({ name, slug }) => [slug, name]),
            search.inv,
            set("inv")
          ),
          Check(h, "Hiring now", search.hiring, set("hiring"))
        ),
      AsyncResult.match(h.queries.companies, {
        onFailure: () =>
          h.p
            .class("note")
            .attr("role", "alert")
            .children("The company list did not load. Reload to try again."),
        onInitial: () => h.p.class("note").children("Loading companies…"),
        onSuccess: ({ value }) =>
          h.div(
            h.p.class("note").children(`${count(value.total)} companies`),
            CompanyList(h, value.rows),
            Pager(h, search.page, value.total, (page) =>
              CompaniesMessage.ClickedPage({ page })
            )
          ),
      })
    );
  },
});

export const CompaniesPage = CompaniesPageNoDeps.pipe(
  Component.provide(Layer.mergeAll(SearchCompanies.layer, GetOverview.layer))
);
