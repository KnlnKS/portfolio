import type { CompanyQuery } from "@portfolio/core/companies";
import type { CompanyRow } from "@portfolio/core/domain";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetOverview, SearchCompanies } from "../queries.ts";
import { AppRoute } from "../routes.ts";
import {
  Favicon,
  Menu,
  Pager,
  count,
  list,
  titled,
  toggled,
} from "../views.ts";

const CompaniesRoute = AppRoute.subset(["Companies"]);
type Search = (typeof CompaniesRoute.Type)["search"];

const FILTERS = ["hiring", "inv", "q"] as const;

const toQuery = (search: Search): CompanyQuery => ({
  hiring: Boolean(search.hiring),
  investors: list(search.inv),
  page: search.page,
  q: search.q ?? "",
});

const CompaniesMessage = UiSchema.TaggedEnum({
  ChangedFilter: { name: Schema.Literals(FILTERS), value: Schema.String },
  ClickedPage: { page: Schema.Int },
});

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
    // As on the jobs page, the server only has the unfiltered first page.
    companies: {
      args: ({ props: { live, route } }) =>
        live ||
        (route.search.page === 1 &&
          FILTERS.every((name) => !route.search[name]))
          ? toQuery(route.search)
          : undefined,
      query: SearchCompanies,
    },
    overview: { args: () => ({}), query: GetOverview },
  },
}).make({
  head: () => [Head.title("Companies")],
  init: () => ({}),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(
        Router.patchSearch(AppRoute, $.props.route, {
          [name]: value || undefined,
          page: undefined,
        }).pipe(Command.asNoop)
      ),
    ClickedPage: ($, { page }) =>
      $.run(
        Router.patchSearch(
          AppRoute,
          $.props.route,
          { page },
          { history: "push", scroll: true }
        ).pipe(Command.asNoop)
      ),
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
            .on("input", ({ value }) =>
              CompaniesMessage.ChangedFilter({ name: "q", value })
            ),
          Menu(
            h,
            "Investor",
            investors.map(({ name, slug }) => [slug, name]),
            list(search.inv),
            (slug) =>
              CompaniesMessage.ChangedFilter({
                name: "inv",
                value: toggled(list(search.inv), slug).join(","),
              })
          ),
          h.label.class("check", search.hiring && "on").children(
            h.input
              .attr("type", "checkbox")
              .checked(Boolean(search.hiring))
              .on("change", ({ checked }) =>
                CompaniesMessage.ChangedFilter({
                  name: "hiring",
                  value: checked ? "1" : "",
                })
              ),
            "Hiring now"
          )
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
