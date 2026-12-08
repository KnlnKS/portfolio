import {
  FUNCTIONS,
  GROUPS_PER_PAGE,
  LEVELS,
  PAGE_SIZE,
  WORKPLACES,
} from "@portfolio/core/domain";
import { ALL_JOBS } from "@portfolio/core/jobs";
import { Effect, Equal, Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlHead, HtmlSubscription } from "effect/ui/html";
import { ListFilter } from "lucide";

import { answerable } from "../../catalog.ts";
import { GetOverview, listedIn } from "../../overview.ts";
import { NO_PREFS, Prefs, PrefsEvent } from "../../prefs.ts";
import {
  AppRoute,
  JOB_FILTERS,
  JobsRoute,
  goToPage,
  list,
  setFilter,
} from "../../routes.ts";
import {
  Icon,
  Menu,
  Pager,
  SearchField,
  Slider,
  TextButton,
  Toggle,
  flat,
} from "../../ui/controls.ts";
import type { Choice } from "../../ui/controls.ts";
import { companyCount, count, counted, titled } from "../../ui/format.ts";
import { CompanyGroup, JobRows } from "../../ui/lists.ts";
import { Results, Tally } from "../../ui/page.ts";
import { SearchJobs, toJobQuery } from "./query.ts";

const PAY = [
  ["", "Any salary"],
  ...[100, 150, 200, 250, 300, 400].map(
    (floor) => [`${floor}`, `$${floor}k+`] as const
  ),
] as const;

const POSTED = [
  ["", "Any time"],
  ["30", "Past month"],
  ["7", "Past week"],
  ["3", "Past 3 days"],
  ["1", "Past day"],
] as const;

const named = (values: readonly string[]): readonly Choice[] =>
  flat(values.map((value) => [value, titled(value)] as const));

const AppNavigation = Router.navigable(AppRoute);

const PANEL = [
  "days",
  "fn",
  "inv",
  "level",
  "loc",
  "pay",
  "saved",
  "wp",
] as const;

const filtersIn = (search: typeof JobsRoute.Type.search) =>
  PANEL.filter((name) => search[name]).length;

const SearchBox = Html.ref("SearchBox", "input");

const ROW_ACTIONS = ["next", "previous", "save", "hide"] as const;

class RowAction extends Command.Service<RowAction>()("RowAction", {
  args: { action: Schema.Literals(ROW_ACTIONS) },
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ action }) =>
      Effect.sync(() => {
        const rows = [...document.querySelectorAll<HTMLElement>(".row")];
        const at = rows.findIndex((row) =>
          row.contains(document.activeElement)
        );
        const focus = (to: number) =>
          rows[Math.max(0, Math.min(rows.length - 1, to))]
            ?.querySelector("a")
            ?.focus();
        if (action === "next" || action === "previous") {
          focus(action === "next" ? at + 1 : at - 1);
          return;
        }
        const button = rows[at]?.querySelector<HTMLElement>(
          action === "save" ? ".save" : ".hide"
        );
        if (action === "hide") {
          focus(at + 1 < rows.length ? at + 1 : at - 1);
        }
        button?.click();
      })
    )
  );
}

const JobsMessage = UiSchema.TaggedEnum({
  ChangedFilter: { name: Schema.Literals(JOB_FILTERS), value: Schema.String },
  ClickedClear: {},
  ClickedFilters: {},
  ClickedHide: { key: Schema.String },
  ClickedMore: { rows: Schema.Int, slug: Schema.String },
  ClickedPage: { page: Schema.Int },
  ClickedSave: { key: Schema.String },
  ClickedUnhide: {},
  PressedRowKey: { action: Schema.Literals(ROW_ACTIONS) },
  PressedSlash: {},
});

const set =
  (name: (typeof JOB_FILTERS)[number]) =>
  ({ value }: { readonly value: string }) =>
    JobsMessage.ChangedFilter({ name, value });

const JobsPageNoDeps = Html.component({
  events: PrefsEvent,
  message: JobsMessage,
  model: Schema.Struct({
    filtering: Schema.Boolean,
    shown: Schema.Record(Schema.String, Schema.Int),
  }),
  name: "JobsPage",
  props: Schema.Struct({
    live: Schema.Boolean,
    prefs: Prefs,
    route: JobsRoute,
  }),
  queries: {
    jobs: {
      args: ({ model, props: { live, prefs, route } }) =>
        answerable(
          live,
          toJobQuery(route.search, prefs, model.shown),
          ALL_JOBS
        ),
      query: SearchJobs,
    },
    overview: { args: () => ({}), query: GetOverview },
  },
}).make({
  head: ($) => [
    Head.title($.props.route.search.q ?? "Jobs at venture-backed companies"),
    HtmlHead.link({
      as: "fetch",
      crossorigin: "anonymous",
      href: "/data/index.bin",
      rel: "preload",
    }),
  ],
  init: ($) => ({
    filtering: filtersIn($.props.route.search) > 0,
    shown: {},
  }),
  subscriptions: () => [
    HtmlSubscription.keySequences([
      { key: "/", message: JobsMessage.PressedSlash() },
      ...(
        [
          ["j", "next"],
          ["k", "previous"],
          ["s", "save"],
          ["x", "hide"],
        ] as const
      ).map(([key, action]) => ({
        key,
        message: JobsMessage.PressedRowKey({ action }),
      })),
    ]),
  ],
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
    ClickedClear: ($) =>
      $.run(AppNavigation.Jobs.replace().pipe(Command.asNoop)),
    ClickedFilters: ($) => $.evolve({ filtering: !$.model.filtering }),
    ClickedHide: ($, { key }) => $.emit(PrefsEvent.ToggledHidden({ key })),
    ClickedMore: ($, { rows, slug }) =>
      $.evolve({ shown: { ...$.model.shown, [slug]: rows } }),
    ClickedPage: ($, { page }) => $.run(goToPage($.props.route, page)),
    ClickedSave: ($, { key }) => $.emit(PrefsEvent.ToggledSaved({ key })),
    ClickedUnhide: ($) => $.emit(PrefsEvent.ClearedHidden()),
    PressedRowKey: ($, { action }) =>
      $.run(RowAction.make({ action }).pipe(Command.asNoop)),
    PressedSlash: ($) =>
      $.run(HtmlCommand.Focus.make({ ref: SearchBox }).pipe(Command.asNoop)),
  },
  view: (h, { filtering }) => {
    const { prefs, route } = h.props;
    const { search } = route;
    const { jobs } = h.queries;
    const investors = listedIn(
      h.queries.overview,
      (loaded) => loaded.investors
    );
    const menu = (
      name: "fn" | "inv" | "level" | "loc" | "wp",
      title: string,
      options: readonly Choice[]
    ) => Menu(h, title, options, list(search[name]), set(name));
    const filters = filtersIn(search);
    const hint = AsyncResult.isSuccess(jobs)
      ? `Search ${counted(jobs.value.jobs, "job")} at ${companyCount(jobs.value.companies)}`
      : "Search jobs";

    return h.main(
      h.section
        .class("band")
        .attr("role", "search")
        .children(
          h.div.class("search-row").children(
            SearchField(
              h,
              "Search titles and companies",
              search.q,
              set("q"),
              hint
            )
              .ref(SearchBox)
              .attr("autofocus", ""),
            h.span.class("tips").children(
              h.button
                .class("filter-button", filters > 0 && "on")
                .attrs({
                  "aria-controls": "filters",
                  "aria-expanded": `${filtering}`,
                  "aria-label": "Filters",
                  type: "button",
                })
                .on("click", JobsMessage.ClickedFilters())
                .children(
                  Icon(h, ListFilter),
                  filters > 0 && h.span.class("count").children(`${filters}`)
                )
            )
          ),
          h.div
            .class("filters")
            .id("filters")
            .attr("hidden", filtering ? undefined : "")
            .children(
              menu(
                "loc",
                "Location",
                listedIn(
                  h.queries.overview,
                  (loaded) => loaded.meta.places
                ).map(({ name, parent, slug }) => ({
                  name,
                  parent,
                  value: slug,
                }))
              ),
              menu(
                "inv",
                "Investor",
                flat(investors.map(({ name, slug }) => [slug, name] as const))
              ),
              menu("wp", "Workplace", named(WORKPLACES)),
              menu("fn", "Function", named(FUNCTIONS)),
              menu("level", "Level", named(LEVELS)),
              Slider(h, "Salary", PAY, search.pay, set("pay")),
              Slider(h, "Date posted", POSTED, search.days, set("days")),
              (prefs.saved.length > 0 || search.saved) &&
                Toggle(
                  h,
                  `Saved ${count(prefs.saved.length)}`,
                  search.saved,
                  set("saved")
                ),
              h.span
                .class("filter-actions")
                .children(
                  prefs.hidden.length > 0 &&
                    TextButton(
                      h,
                      `Show ${prefs.hidden.length} hidden`,
                      JobsMessage.ClickedUnhide()
                    ),
                  !Equal.equals(toJobQuery(search, NO_PREFS), ALL_JOBS) &&
                    TextButton(h, "Clear", JobsMessage.ClickedClear())
                )
            ),
          Tally(h, jobs, {
            order: "newest first",
            unseen: true,
            things: "jobs",
            total: (found) =>
              `${counted(found.jobs, "job")} at ${companyCount(found.companies)}`,
          })
        ),
      Results(h, jobs, (found) => [
        h.div.class("groups").children(
          found.groups.map(({ company, rows, total }) => {
            const more = Math.min(PAGE_SIZE, total - rows.length);
            return CompanyGroup(h, company, investors, [
              JobRows(h, {
                onHide: (key) => JobsMessage.ClickedHide({ key }),
                onSave: (key) => JobsMessage.ClickedSave({ key }),
                rows,
                saved: prefs.saved,
              }),
              more > 0 &&
                TextButton(
                  h,
                  `Show ${count(more)} more at ${company.name}`,
                  JobsMessage.ClickedMore({
                    rows: rows.length + more,
                    slug: company.slug,
                  }),
                  "more"
                ),
            ]);
          })
        ),
        Pager(
          h,
          search.page,
          found.companies,
          GROUPS_PER_PAGE,
          companyCount,
          (page) => JobsMessage.ClickedPage({ page })
        ),
      ])
    );
  },
});

export const JobsPage = JobsPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(SearchJobs.layer, GetOverview.layer, RowAction.layer)
  )
);
