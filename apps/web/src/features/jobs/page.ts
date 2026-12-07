import { FUNCTIONS, LEVELS, WORKPLACES } from "@portfolio/core/domain";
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
import { Check, JobList, Menu, Pager, count, titled } from "../../views.ts";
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

/** Keyboard actions on the row that holds focus, read straight off the page. */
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
          action === "save" ? ".star" : ".hide"
        );
        // Hiding removes the row, so focus moves on before it goes.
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
  model: Schema.Struct({}),
  name: "JobsPage",
  props: Schema.Struct({
    live: Schema.Boolean,
    prefs: Prefs,
    route: JobsRoute,
  }),
  queries: {
    jobs: {
      args: ({ props: { live, prefs, route } }) =>
        answerable(live, toJobQuery(route.search, prefs), ALL_JOBS),
      query: SearchJobs,
    },
    overview: { args: () => ({}), query: GetOverview },
  },
}).make({
  head: ($) => [
    Head.title($.props.route.search.q ?? "Jobs at venture-backed companies"),
    // Starts the index download before the script that asks for it has run.
    HtmlHead.link({
      as: "fetch",
      crossorigin: "anonymous",
      href: "/data/index.bin",
      rel: "preload",
    }),
  ],
  init: () => ({}),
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
    const overview = AsyncResult.isSuccess(h.queries.overview)
      ? h.queries.overview.value
      : undefined;
    const select = (
      name: "days" | "pay",
      title: string,
      options: readonly (readonly [string, string])[]
    ) =>
      h.select
        .attr("aria-label", title)
        .class(search[name] && "on")
        .value(search[name] ?? "")
        .on("change", set(name))
        .children(
          options.map(([value, text]) =>
            h.option.key(value).attr("value", value).children(text)
          )
        );

    return h.section.class("jobs").children(
      h.div
        .class("filters")
        .attr("role", "search")
        .children(
          h.input
            .ref(SearchBox)
            .class("q")
            .attrs({
              "aria-label": "Search titles and companies",
              autofocus: "",
              placeholder: "Search titles and companies   /",
              type: "search",
            })
            .value(search.q ?? "")
            .on("input", set("q")),
          h.input
            .class("loc")
            .attrs({
              "aria-label": "Location",
              list: "locations",
              placeholder: "Location",
              type: "search",
            })
            .value(search.loc ?? "")
            .on("input", set("loc")),
          h.datalist
            .id("locations")
            .children(
              (overview?.meta.topLocations ?? []).map((place) =>
                h.option.key(place).attr("value", place)
              )
            ),
          menu("wp", "Workplace", WORKPLACES),
          menu("fn", "Function", FUNCTIONS),
          menu("level", "Level", LEVELS),
          Menu(
            h,
            "Investor",
            (overview?.investors ?? []).map(({ name, slug }) => [slug, name]),
            search.inv,
            set("inv")
          ),
          select("pay", "Salary", PAY),
          select("days", "Posted", POSTED),
          Check(h, `Saved · ${prefs.saved.length}`, search.saved, set("saved")),
          !Equal.equals(toJobQuery(search, NO_PREFS), ALL_JOBS) &&
            h.button
              .class("clear")
              .attr("type", "button")
              .on("click", JobsMessage.ClickedClear())
              .children("Clear")
        ),
      AsyncResult.match(h.queries.jobs, {
        onFailure: () =>
          h.p
            .class("note")
            .attr("role", "alert")
            .children("The job index did not load. Reload to try again."),
        onInitial: () => h.p.class("note").children("Loading jobs…"),
        onSuccess: ({ value, waiting }) =>
          h.div.attr("aria-busy", `${waiting}`).children(
            h.p
              .class("note")
              .children(
                `${count(value.total)} ${value.total === 1 ? "job" : "jobs"}`,
                search.company && ` at ${search.company}`,
                prefs.hidden.length > 0 &&
                  h.button
                    .class("link")
                    .attr("type", "button")
                    .on("click", JobsMessage.ClickedUnhide())
                    .children(`Show ${prefs.hidden.length} hidden`)
              ),
            JobList(h, {
              onHide: (key) => JobsMessage.ClickedHide({ key }),
              onSave: (key) => JobsMessage.ClickedSave({ key }),
              rows: value.rows,
              saved: prefs.saved,
            }),
            Pager(h, search.page, value.total, (page) =>
              JobsMessage.ClickedPage({ page })
            )
          ),
      })
    );
  },
});

export const JobsPage = JobsPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(SearchJobs.layer, GetOverview.layer, RowAction.layer)
  )
);
