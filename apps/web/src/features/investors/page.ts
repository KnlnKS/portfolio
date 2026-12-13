import { INVESTOR_SORTS, STATUSES } from "@portfolio/core/domain";
import {
  ALL_INVESTORS,
  countIn,
  searchInvestors,
} from "@portfolio/core/investors";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetOverview } from "../../overview.ts";
import {
  AppRoute,
  INVESTOR_FILTERS,
  InvestorsRoute,
  setFilter,
} from "../../routes.ts";
import {
  ExternalLink,
  Logo,
  SearchField,
  SortMenu,
} from "../../ui/controls.ts";
import { companyCount, counted } from "../../ui/format.ts";
import { Rows } from "../../ui/lists.ts";
import { menusFor, named } from "../../ui/menu.ts";
import { FilterBand, Results } from "../../ui/page.ts";
import { toInvestorQuery } from "./query.ts";

const SORT_NAMES = {
  companies: "Most companies first",
  name: "Name, A to Z",
} as const;

const InvestorsMessage = UiSchema.TaggedEnum({
  ChangedFilter: {
    name: Schema.Literals(INVESTOR_FILTERS),
    value: Schema.String,
  },
});

const set =
  (name: (typeof INVESTOR_FILTERS)[number]) =>
  ({ value }: { readonly value: string }) =>
    InvestorsMessage.ChangedFilter({ name, value });

const InvestorsPageNoDeps = Html.component({
  message: InvestorsMessage,
  model: Schema.Struct({}),
  name: "InvestorsPage",
  props: Schema.Struct({ live: Schema.Boolean, route: InvestorsRoute }),
  queries: { overview: { args: () => ({}), query: GetOverview } },
}).make({
  head: () => [Head.title("Investors")],
  init: () => ({}),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
  },
  view: (h) => {
    const { live, route } = h.props;
    const { search } = route;
    const { overview } = h.queries;
    const query = toInvestorQuery(search);
    const investors = AsyncResult.map(overview, (loaded) =>
      searchInvestors(loaded.investors, query)
    );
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
                AsyncResult.isSuccess(investors) && investors.value.length > 0
                  ? `Search ${counted(investors.value.length, "investor")}`
                  : "Search investors",
              title: "Search investors",
              value: search.q ?? "",
            },
          }),
          menus: [
            menusFor(
              h,
              search,
              set,
              live
            )(
              "status",
              "Status",
              named(
                STATUSES,
                AsyncResult.isSuccess(overview)
                  ? STATUSES.map((status) =>
                      countIn(overview.value.companies, [status])
                    )
                  : undefined
              )
            ),
          ],
          settings: [
            SortMenu(
              h,
              SORT_NAMES,
              INVESTOR_SORTS,
              query.sort,
              ALL_INVESTORS.sort,
              set("sort")
            ),
          ],
        },
      }),
      Results(h, investors, {
        list: (found) => [
          Rows(
            h,
            "investor",
            found,
            (investor) => investor.slug,
            (investor) => {
              const backed = { inv: investor.slug, status: search.status };
              return [
                Logo(h, investor.domain, 32),
                h.a
                  .class("title")
                  .attr("href", AppRoute.Jobs.href({ search: backed }))
                  .children(investor.name),
                h.a
                  .class("over", "soft", "end")
                  .attr("href", AppRoute.Companies.href({ search: backed }))
                  .children(companyCount(investor.companies)),
                h.span.class("end").children(counted(investor.jobs, "job")),
                ExternalLink(h, investor.url, "Website", "over", "soft", "end"),
              ];
            }
          ),
        ],
        tally: (found) => counted(found.length, "investor"),
        things: "investors",
        total: (found) => found.length,
      })
    );
  },
});

export const InvestorsPage = InvestorsPageNoDeps.pipe(
  Component.provide(GetOverview.layer)
);
