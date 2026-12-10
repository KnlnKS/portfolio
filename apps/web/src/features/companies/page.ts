import { ALL_COMPANIES } from "@portfolio/core/companies";
import { PAGE_SIZE } from "@portfolio/core/domain";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { answerable } from "../../catalog.ts";
import { GetOverview, listedIn } from "../../overview.ts";
import {
  AppRoute,
  COMPANY_FILTERS,
  CompaniesRoute,
  goToPage,
  list,
  setFilter,
} from "../../routes.ts";
import {
  Logo,
  Menu,
  Pager,
  SearchField,
  Toggle,
  flat,
} from "../../ui/controls.ts";
import { companyCount, counted, titled } from "../../ui/format.ts";
import { Rows } from "../../ui/lists.ts";
import { Band, Results, Tally } from "../../ui/page.ts";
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
    return h.main(
      Band(
        h,
        [
          SearchField(
            h,
            "Search companies",
            search.q,
            set("q"),
            AsyncResult.isSuccess(companies)
              ? `Search ${companyCount(companies.value.total)}`
              : "Search companies"
          ),
        ],
        h.div
          .class("line")
          .children(
            Menu(
              h,
              "Investor",
              flat(listedIn(h.queries.overview, (loaded) => loaded.investors)),
              list(search.inv),
              set("inv")
            ),
            Toggle(h, "Hiring now", search.hiring, set("hiring"))
          ),
        Tally(h, companies, {
          order: "most open jobs first",
          things: "companies",
          total: (found) => companyCount(found.total),
        })
      ).attr("role", "search"),
      Results(h, companies, (found) => [
        Rows(
          h,
          "company",
          found.rows,
          (row) => row.slug,
          (row) => [
            Logo(h, row.domain, 32),
            h.a
              .class("title")
              .attr(
                "href",
                AppRoute.Company.href({ params: { slug: row.slug } })
              )
              .children(row.name),
            h.span.class("about", "soft").children(row.description),
            h.span.class("status", "soft").children(titled(row.status ?? "")),
            h.span
              .class("end")
              .children(row.jobs > 0 && counted(row.jobs, "job")),
          ]
        ),
        Pager(h, search.page, found.total, PAGE_SIZE, companyCount, (page) =>
          CompaniesMessage.ClickedPage({ page })
        ),
      ])
    );
  },
});

export const CompaniesPage = CompaniesPageNoDeps.pipe(
  Component.provide(Layer.mergeAll(SearchCompanies.layer, GetOverview.layer))
);
