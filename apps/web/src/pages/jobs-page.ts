import { FUNCTIONS, LEVELS, WORKPLACES } from "@portfolio/core/domain";
import type { JobQuery } from "@portfolio/core/jobs";
import { Effect, Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlHead, HtmlSubscription } from "effect/ui/html";

import { NO_PREFS, Prefs, PrefsEvent } from "../prefs.ts";
import { GetOverview, SearchJobs } from "../queries.ts";
import { AppRoute } from "../routes.ts";
import {
  JobList,
  Menu,
  Pager,
  count,
  list,
  titled,
  toggled,
} from "../views.ts";

const JobsRoute = AppRoute.subset(["Jobs"]);
type Search = (typeof JobsRoute.Type)["search"];

const FILTERS = [
  "company",
  "days",
  "fn",
  "inv",
  "level",
  "loc",
  "pay",
  "q",
  "saved",
  "wp",
] as const;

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

const among = <A extends string>(values: readonly A[], value?: string) =>
  values.filter((known) => list(value).includes(known));

const int = (value?: string) => Math.trunc(Number(value)) || 0;

const filtered = (search: Search) =>
  search.page > 1 || FILTERS.some((name) => search[name]);

const toQuery = (search: Search, prefs: Prefs): JobQuery => ({
  company: search.company ?? "",
  days: int(search.days),
  fn: among(FUNCTIONS, search.fn),
  hide: prefs.hidden,
  investors: list(search.inv),
  level: among(LEVELS, search.level),
  location: search.loc ?? "",
  minSalary: int(search.pay),
  only: search.saved ? prefs.saved : null,
  page: search.page,
  q: search.q ?? "",
  workplace: among(WORKPLACES, search.wp),
});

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
  ChangedFilter: { name: Schema.Literals(FILTERS), value: Schema.String },
  ClickedClear: {},
  ClickedHide: { key: Schema.String },
  ClickedPage: { page: Schema.Int },
  ClickedSave: { key: Schema.String },
  ClickedUnhide: {},
  PressedRowKey: { action: Schema.Literals(ROW_ACTIONS) },
  PressedSlash: {},
});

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
    // Until the page runs in the browser, only the precomputed first page
    // can be answered; see `Catalog.layerFirstPage`.
    jobs: {
      args: ({ props }) => {
        if (props.live) {
          return toQuery(props.route.search, props.prefs);
        }
        return filtered(props.route.search)
          ? undefined
          : toQuery(props.route.search, NO_PREFS);
      },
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
      $.run(
        Router.patchSearch(AppRoute, $.props.route, {
          [name]: value || undefined,
          page: undefined,
        }).pipe(Command.asNoop)
      ),
    ClickedClear: ($) =>
      $.run(AppNavigation.Jobs.replace().pipe(Command.asNoop)),
    ClickedHide: ($, { key }) => $.emit(PrefsEvent.ToggledHidden({ key })),
    ClickedPage: ($, { page }) =>
      $.run(
        Router.patchSearch(
          AppRoute,
          $.props.route,
          { page },
          { history: "push", scroll: true }
        ).pipe(Command.asNoop)
      ),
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
    const set =
      (name: (typeof FILTERS)[number]) =>
      ({ value }: { readonly value: string }) =>
        JobsMessage.ChangedFilter({ name, value });
    const toggle = (name: "fn" | "inv" | "level" | "wp") => (value: string) =>
      JobsMessage.ChangedFilter({
        name,
        value: toggled(list(search[name]), value).join(","),
      });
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
          Menu(
            h,
            "Workplace",
            WORKPLACES.map((value) => [value, titled(value)]),
            list(search.wp),
            toggle("wp")
          ),
          Menu(
            h,
            "Function",
            FUNCTIONS.map((value) => [value, titled(value)]),
            list(search.fn),
            toggle("fn")
          ),
          Menu(
            h,
            "Level",
            LEVELS.map((value) => [value, titled(value)]),
            list(search.level),
            toggle("level")
          ),
          Menu(
            h,
            "Investor",
            (overview?.investors ?? []).map(({ name, slug }) => [slug, name]),
            list(search.inv),
            toggle("inv")
          ),
          select("pay", "Salary", PAY),
          select("days", "Posted", POSTED),
          h.label.class("check", search.saved && "on").children(
            h.input
              .attr("type", "checkbox")
              .checked(Boolean(search.saved))
              .on("change", ({ checked }) =>
                JobsMessage.ChangedFilter({
                  name: "saved",
                  value: checked ? "1" : "",
                })
              ),
            `Saved · ${prefs.saved.length}`
          ),
          filtered(search) &&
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

const AppNavigation = Router.navigable(AppRoute);

export const JobsPage = JobsPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(SearchJobs.layer, GetOverview.layer, RowAction.layer)
  )
);
