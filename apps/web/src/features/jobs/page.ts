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

import { answerable } from "../../catalog.ts";
import { GetOverview } from "../../overview.ts";
import { NO_PREFS, Prefs, PrefsEvent } from "../../prefs.ts";
import {
  AppRoute,
  JOB_FILTERS,
  JobsRoute,
  goToPage,
  setFilter,
} from "../../routes.ts";
import {
  Check,
  Menu,
  Pager,
  SearchField,
  Select,
  TextButton,
} from "../../ui/controls.ts";
import { companyCount, count, counted, titled } from "../../ui/format.ts";
import { CompanyGroup, JobRows } from "../../ui/lists.ts";
import { Results, Tally } from "../../ui/page.ts";
import { SearchJobs, toJobQuery } from "./query.ts";

const PAY = [
  ["", "Any salary"],
  ["1", "Salary listed"],
  ...[100, 150, 200, 250, 300, 400].map(
    (floor) => [`${floor}`, `$${floor}k+`] as const
  ),
] as const;

const POSTED = [
  ["", "Any time"],
  ["1", "Past day"],
  ["3", "Past 3 days"],
  ["7", "Past week"],
  ["30", "Past month"],
] as const;

const AppNavigation = Router.navigable(AppRoute);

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
  model: Schema.Struct({ shown: Schema.Record(Schema.String, Schema.Int) }),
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
  init: () => ({ shown: {} }),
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
  view: (h) => {
    const { prefs, route } = h.props;
    const { search } = route;
    const { jobs } = h.queries;
    const investors = AsyncResult.isSuccess(h.queries.overview)
      ? h.queries.overview.value.investors
      : [];
    const places = AsyncResult.isSuccess(h.queries.overview)
      ? h.queries.overview.value.meta.topPlaces
      : [];
    const menu = (
      name: "fn" | "level" | "wp",
      title: string,
      values: readonly string[]
    ) =>
      Menu(
        h,
        title,
        values.map((value) => [value, titled(value)]),
        search[name],
        set(name)
      );

    return h.main(
      h.section
        .class("band")
        .attr("role", "search")
        .children(
          SearchField(
            h,
            "Search titles and companies",
            search.q,
            set("q"),
            "Search jobs"
          )
            .ref(SearchBox)
            .attr("autofocus", ""),
          h.div.class("filters").children(
            h.input
              .class("place")
              .attrs({
                "aria-label": "Location",
                list: "locations",
                placeholder: "Any location",
                type: "search",
              })
              .value(search.loc ?? "")
              .on("input", set("loc")),
            h.datalist
              .id("locations")
              .children(
                places.map((place) => h.option.key(place).attr("value", place))
              ),
            Menu(
              h,
              "Investor",
              investors.map(({ name, slug }) => [slug, name]),
              search.inv,
              set("inv")
            ),
            menu("wp", "Workplace", WORKPLACES),
            menu("fn", "Function", FUNCTIONS),
            menu("level", "Level", LEVELS),
            Select(h, "Salary", PAY, search.pay, set("pay")),
            Select(h, "Posted", POSTED, search.days, set("days")),
            Check(
              h,
              `Saved (${prefs.saved.length})`,
              search.saved,
              set("saved")
            )
          ),
          Tally(h, jobs, {
            order: "newest first",
            things: "jobs",
            total: (found) =>
              `${counted(found.jobs, "job")} at ${companyCount(found.companies)}`,
          }).children(
            prefs.hidden.length > 0 &&
              TextButton(
                h,
                `Show ${prefs.hidden.length} hidden`,
                JobsMessage.ClickedUnhide()
              ),
            !Equal.equals(toJobQuery(search, NO_PREFS), ALL_JOBS) &&
              TextButton(h, "Start over", JobsMessage.ClickedClear())
          )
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
        Pager(h, search.page, found.companies, GROUPS_PER_PAGE, (page) =>
          JobsMessage.ClickedPage({ page })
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
