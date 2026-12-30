import { ALL_COMPANIES } from "@portfolio/core/companies";
import {
  COMPANY_SORTS,
  CompanyRef,
  PAGE_SIZE,
  STATUSES,
} from "@portfolio/core/domain";
import { COMPANY_DIRECTORY } from "@portfolio/core/snapshot";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { answerable } from "../../catalog.ts";
import { PageEvent } from "../../events.ts";
import { GetOverview, listedIn } from "../../overview.ts";
import {
  AppRoute,
  COMPANY_FILTERS,
  CompaniesRoute,
  goToPage,
  setFilter,
  sorting,
} from "../../routes.ts";
import { Logo, Pager, SortMenu } from "../../ui/controls.ts";
import { companyCount, counted, titled } from "../../ui/format.ts";
import { Rows } from "../../ui/lists.ts";
import { chipsFor, flat, menusFor, named } from "../../ui/menu.ts";
import { FilterBand, Results } from "../../ui/page.ts";
import { SearchCompanies, toCompanyQuery } from "./query.ts";

const TITLES = { inv: "Investor", status: "Status" } as const;

const SORT_NAMES = {
  jobs: "Most roles first",
  name: "Name, A to Z",
  relevance: "Name matches first",
  newest: "Newest jobs first",
} as const;

const CompaniesMessage = UiSchema.TaggedEnum({
  ChangedFilter: {
    name: Schema.Literals(COMPANY_FILTERS),
    value: Schema.String,
  },
  ClickedPage: { page: Schema.Int },
  Reached: { company: CompanyRef },
});

const set =
  (name: (typeof COMPANY_FILTERS)[number]) =>
  ({ value }: { readonly value: string }) =>
    CompaniesMessage.ChangedFilter({ name, value });

const CompaniesPageNoDeps = Html.component({
  events: PageEvent,
  message: CompaniesMessage,
  model: Schema.Struct({}),
  name: "CompaniesPage",
  props: Schema.Struct({
    live: Schema.Boolean,
    reached: Schema.NullOr(CompanyRef),
    route: CompaniesRoute,
  }),
  queries: {
    companies: {
      args: ({ props: { live, route } }) =>
        answerable(live, toCompanyQuery(route.search), ALL_COMPANIES),
      query: SearchCompanies,
    },
    overview: { args: () => ({}), query: GetOverview },
  },
}).make({
  head: () => [
    Head.title("Companies"),
    HtmlHead.meta({
      content:
        "Every company backed by top venture firms, with the jobs each has open.",
      name: "description",
    }),
  ],
  init: () => ({}),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
    ClickedPage: ($, { page }) => $.run(goToPage($.props.route, page)),
    Reached: ($, { company }) => $.emit(PageEvent.ReachedCompany({ company })),
  },
  view: (h) => {
    const { live, reached, route } = h.props;
    const { search } = route;
    const { companies } = h.queries;
    const counts = AsyncResult.isSuccess(companies)
      ? companies.value.counts
      : undefined;
    const choices = {
      inv: flat(
        listedIn(h.queries.overview, (loaded) => loaded.investors),
        counts?.investors
      ),
      status: named(STATUSES, counts?.status),
    };
    const { fallback, orders } = sorting(COMPANY_SORTS, search);
    const menu = menusFor(h, search, set, live);
    return h.main(
      FilterBand(h, {
        key: "filters",
        props: {
          autofocus: false,
          chips: chipsFor(search, choices),
          hint: "Search companies",
          route,
          title: "Search company names and descriptions",
        },
        slots: {
          menus: [
            menu("inv", TITLES.inv, choices.inv, { search: true }),
            menu("status", TITLES.status, choices.status),
          ],
        },
      }),
      Results(h, companies, {
        route,
        counted: companyCount,
        names: { ...TITLES, q: `“${search.q}”` },
        index: COMPANY_DIRECTORY,
        list: (found) => [
          Rows(
            h,
            "company",
            found.rows,
            (row) => row.slug,
            (row) => [
              Logo(h, row, 32, reached?.slug === row.slug),
              h.a
                .class("title")
                .on("focus", CompaniesMessage.Reached({ company: row }))
                .on("pointerdown", CompaniesMessage.Reached({ company: row }))
                .attr(
                  "href",
                  AppRoute.Company.href({ params: { slug: row.slug } })
                )
                .children(row.name),
              h.span.class("about", "soft").children(row.description),
              h.span.class("status", "soft").children(titled(row.status)),
              h.span.class("end").children(counted(row.jobs, "role")),
            ]
          ),
          Pager(h, search.page, found.total, PAGE_SIZE, companyCount, (page) =>
            CompaniesMessage.ClickedPage({ page })
          ),
        ],
        settings: [
          SortMenu(
            h,
            SORT_NAMES,
            orders,
            fallback,
            search.sort,
            live,
            set("sort")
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
