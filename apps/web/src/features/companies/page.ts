import { ALL_COMPANIES } from "@portfolio/core/companies";
import { COMPANY_SORTS, PAGE_SIZE, STATUSES } from "@portfolio/core/domain";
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
  setFilter,
} from "../../routes.ts";
import {
  IconToggle,
  Logo,
  Pager,
  SearchField,
  SortMenu,
} from "../../ui/controls.ts";
import { companyCount, counted, titled } from "../../ui/format.ts";
import { Rows } from "../../ui/lists.ts";
import { alphabetical, menusFor, named } from "../../ui/menu.ts";
import { FilterBand, Results } from "../../ui/page.ts";
import { SearchCompanies, toCompanyQuery } from "./query.ts";

const SORT_NAMES = {
  jobs: "Most jobs first",
  name: "Name, A to Z",
  newest: "Newest jobs first",
} as const;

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
    const { live, route } = h.props;
    const { search } = route;
    const { companies } = h.queries;
    const menu = menusFor(h, search, set, live);
    return h.main(
      FilterBand(h, {
        key: "filters",
        props: { route },
        slots: {
          search: SearchField(h, {
            onEmit: set("q"),
            props: {
              autofocus: false,
              hint:
                AsyncResult.isSuccess(companies) && companies.value.total > 0
                  ? `Search ${companyCount(companies.value.total)}`
                  : "Search companies",
              title: "Search companies",
              value: search.q ?? "",
            },
          }),
          menus: [
            menu(
              "inv",
              "Investor",
              alphabetical(
                listedIn(h.queries.overview, (loaded) => loaded.investors)
              ),
              { excludes: true, search: true }
            ),
            menu("status", "Status", named(STATUSES)),
          ],
          settings: [
            IconToggle(
              h,
              "Hiring now",
              "briefcase",
              Boolean(search.hiring),
              CompaniesMessage.ChangedFilter({
                name: "hiring",
                value: search.hiring ? "" : "1",
              })
            ),
            SortMenu(
              h,
              SORT_NAMES,
              COMPANY_SORTS,
              toCompanyQuery(search).sort,
              ALL_COMPANIES.sort,
              set("sort")
            ),
          ],
        },
      }),
      Results(h, companies, {
        list: (found) => [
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
        ],
        tally: (found) => companyCount(found.total),
        things: "companies",
        total: (found) => found.total,
      })
    );
  },
});

export const CompaniesPage = CompaniesPageNoDeps.pipe(
  Component.provide(Layer.mergeAll(SearchCompanies.layer, GetOverview.layer))
);
