import { ALL_COMPANIES } from "@portfolio/core/companies";
import { PAGE_SIZE } from "@portfolio/core/domain";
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
import { Check, Menu, Pager, SearchField } from "../../ui/controls.ts";
import { companyCount, counted, titled } from "../../ui/format.ts";
import { Logo } from "../../ui/lists.ts";
import { Results, Tally } from "../../ui/page.ts";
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
          Logo(h, row.domain, 32),
          h.a
            .class("title")
            .attr("href", AppRoute.Company.href({ params: { slug: row.slug } }))
            .children(row.name),
          h.span.class("about", "soft").children(row.description),
          h.span.class("status", "soft").children(titled(row.status ?? "")),
          h.span.class("end").children(row.jobs > 0 && counted(row.jobs, "job"))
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
    const { companies } = h.queries;
    const investors = AsyncResult.isSuccess(h.queries.overview)
      ? h.queries.overview.value.investors
      : [];
    return h.main(
      h.section
        .class("band")
        .attr("role", "search")
        .children(
          SearchField(h, "Search companies", search.q, set("q")),
          h.div.class("filters").children(
            Menu(
              h,
              "Investor",
              investors.map(({ name, slug }) => [slug, name]),
              search.inv,
              set("inv")
            ),
            Check(h, "Hiring now", search.hiring, set("hiring"))
          ),
          Tally(h, companies, {
            order: "most open jobs first",
            things: "companies",
            total: (found) => companyCount(found.total),
          })
        ),
      Results(h, companies, (found) => [
        CompanyList(h, found.rows),
        Pager(h, search.page, found.total, PAGE_SIZE, (page) =>
          CompaniesMessage.ClickedPage({ page })
        ),
      ])
    );
  },
});

export const CompaniesPage = CompaniesPageNoDeps.pipe(
  Component.provide(Layer.mergeAll(SearchCompanies.layer, GetOverview.layer))
);
