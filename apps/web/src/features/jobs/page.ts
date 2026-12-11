import {
  FUNCTIONS,
  GROUPS_PER_PAGE,
  LEVELS,
  PAGE_SIZE,
  SORTS,
  STATUSES,
  WORKPLACES,
} from "@portfolio/core/domain";
import type { JobGroups } from "@portfolio/core/domain";
import { ALL_JOBS } from "@portfolio/core/jobs";
import { Equal, Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { answerable } from "../../catalog.ts";
import { GetCompany } from "../../company.ts";
import { GetOverview, listedIn } from "../../overview.ts";
import { NO_PREFS, Prefs, PrefsEvent } from "../../prefs.ts";
import {
  AppRoute,
  JOB_FILTERS,
  JOB_FILTER_ROW,
  JobsRoute,
  goToPage,
  list,
  setFilter,
} from "../../routes.ts";
import {
  FilterButton,
  Pager,
  SearchField,
  Select,
  Slider,
  TextButton,
  Toggle,
  focus,
} from "../../ui/controls.ts";
import { companyCount, count, counted, titled } from "../../ui/format.ts";
import { CompanyGroup, JobRows, JobTitle, JobUndo } from "../../ui/lists.ts";
import { Menu, flat } from "../../ui/menu.ts";
import { Band, Results } from "../../ui/page.ts";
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

const SORT_NAMES = {
  newest: "Newest first",
  relevance: "Most relevant first",
  salary: "Highest salary first",
} as const;

const named = (values: readonly string[], counts?: readonly number[]) =>
  flat(
    values.map((slug) => ({ name: titled(slug), slug })),
    counts
  );

const tally = (found: JobGroups) =>
  `${counted(found.jobs, "job")} at ${companyCount(found.companies)}`;

const AppNavigation = Router.navigable(AppRoute);

const filtersIn = (search: typeof JobsRoute.Type.search) =>
  JOB_FILTER_ROW.filter((name) => search[name]).length;

const Undo = Schema.Struct({
  keys: Schema.Array(Schema.String),
  visit: Schema.Int,
});

const undoable = ({ keys, visit }: typeof Undo.Type, now: number) =>
  visit === now ? keys : [];

const JobsMessage = UiSchema.TaggedEnum({
  ChangedFilter: { name: Schema.Literals(JOB_FILTERS), value: Schema.String },
  ClickedClear: {},
  ClickedFilters: {},
  ClickedMore: { rows: Schema.Int, slug: Schema.String },
  ClickedPage: { page: Schema.Int },
  ClickedSave: { key: Schema.String },
  ClickedUnhide: {},
  ToggledHidden: { key: Schema.String },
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
    undo: Undo,
  }),
  name: "JobsPage",
  props: Schema.Struct({
    live: Schema.Boolean,
    prefs: Prefs,
    route: JobsRoute,
    visit: Schema.Int,
  }),
  queries: {
    company: {
      args: ({ props: { route } }) =>
        route.search.company ? { slug: route.search.company } : undefined,
      query: GetCompany,
    },
    jobs: {
      args: ({ model, props: { live, prefs, route, visit } }) => {
        const kept = undoable(model.undo, visit);
        return answerable(
          live,
          toJobQuery(
            route.search,
            {
              ...prefs,
              hidden: prefs.hidden.filter((key) => !kept.includes(key)),
            },
            model.shown
          ),
          ALL_JOBS
        );
      },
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
    undo: { keys: [], visit: $.props.visit },
  }),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
    ClickedClear: ($) =>
      $.run(AppNavigation.Jobs.replace().pipe(Command.asNoop)),
    ClickedFilters: ($) => $.evolve({ filtering: !$.model.filtering }),
    ClickedMore: ($, { rows, slug }) =>
      $.evolve({ shown: { ...$.model.shown, [slug]: rows } }),
    ClickedPage: ($, { page }) => $.run(goToPage($.props.route, page)),
    ClickedSave: ($, { key }) => $.emit(PrefsEvent.ToggledSaved({ key })),
    ClickedUnhide: ($) => $.emit(PrefsEvent.ClearedHidden()),
    ToggledHidden: ($, { key }) => {
      const { prefs, visit } = $.props;
      const kept = undoable($.model.undo, visit).filter(
        (other) => other !== key
      );
      const hiding = !prefs.hidden.includes(key);
      return $.evolve({
        undo: { keys: hiding ? [...kept, key] : kept, visit },
      })
        .emit(PrefsEvent.ToggledHidden({ key }))
        .run(hiding ? focus(JobUndo.at(key)) : focus(JobTitle.at(key)));
    },
  },
  view: (h, { filtering }) => {
    const { prefs, route } = h.props;
    const { search } = route;
    const { jobs } = h.queries;
    const employer =
      (AsyncResult.isSuccess(h.queries.company) &&
        h.queries.company.value?.company.name) ||
      search.company;
    const investors = listedIn(
      h.queries.overview,
      (loaded) => loaded.investors
    );
    const counts = AsyncResult.isSuccess(jobs) ? jobs.value.counts : undefined;
    const menu = (
      name: "fn" | "inv" | "level" | "loc" | "status" | "wp",
      title: string,
      options: ReturnType<typeof flat>,
      filtered = false
    ) =>
      Menu(h, {
        key: name,
        onEmit: set(name),
        props: {
          list: options,
          picked: list(search[name]),
          search: filtered,
          title,
        },
      });
    const asked = toJobQuery(search, NO_PREFS);

    return h.main(
      Band(
        h,
        [
          SearchField(h, {
            onEmit: set("q"),
            props: {
              autofocus: true,
              hint:
                AsyncResult.isSuccess(jobs) && jobs.value.jobs > 0
                  ? `Search ${tally(jobs.value)}`
                  : "Search jobs",
              title: "Search titles and companies",
              value: search.q ?? "",
            },
          }),
          h.span
            .class("tips")
            .children(
              FilterButton(
                h,
                "filters",
                filtering,
                filtersIn(search),
                JobsMessage.ClickedFilters()
              )
            ),
        ],
        h.div
          .class("line", "filters")
          .id("filters")
          .attr("hidden", filtering ? undefined : "")
          .children(
            search.company &&
              Toggle(h, `At ${employer}`, search.company, set("company")),
            menu(
              "loc",
              "Location",
              listedIn(h.queries.overview, (loaded) => loaded.meta.places),
              true
            ),
            menu("inv", "Investor", flat(investors, counts?.investors), true),
            menu("wp", "Workplace", named(WORKPLACES, counts?.workplace)),
            menu("fn", "Function", named(FUNCTIONS, counts?.fn)),
            menu("level", "Level", named(LEVELS, counts?.level)),
            Slider(h, "Salary", PAY, search.pay, set("pay")),
            Slider(h, "Date posted", POSTED, search.days, set("days")),
            menu(
              "status",
              "Status",
              named(STATUSES, counts?.status).filter(
                ({ count: left, slug }) =>
                  left !== 0 || list(search.status).includes(slug)
              )
            )
          )
      ).attr("role", "search"),
      Results(h, jobs, {
        actions: [
          Select(
            h,
            "Sort",
            SORTS.filter(
              (order) =>
                order !== "relevance" || search.q || order === asked.sort
            ).map((order) => [order, SORT_NAMES[order]] as const),
            asked.sort,
            set("sort")
          ),
          h.span
            .class("summary-actions")
            .children(
              (prefs.saved.length > 0 || search.saved) &&
                Toggle(
                  h,
                  `Saved ${count(prefs.saved.length)}`,
                  search.saved,
                  set("saved")
                ),
              prefs.hidden.length > 0 &&
                TextButton(
                  h,
                  `Show ${prefs.hidden.length} hidden`,
                  JobsMessage.ClickedUnhide()
                ),
              !Equal.equals(asked, ALL_JOBS) &&
                TextButton(h, "Clear", JobsMessage.ClickedClear())
            ),
        ],
        list: (found) => [
          h.div.class("groups").children(
            found.groups.map(({ company, rows, total }) => {
              const more = Math.min(PAGE_SIZE, total - rows.length);
              return CompanyGroup(h, company, investors, [
                JobRows(h, {
                  hiding: {
                    hidden: prefs.hidden,
                    onToggle: (key) => JobsMessage.ToggledHidden({ key }),
                  },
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
        ],
        tally,
        things: "jobs",
        total: (found) => found.jobs,
      })
    );
  },
});

export const JobsPage = JobsPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(GetCompany.layer, GetOverview.layer, SearchJobs.layer)
  )
);
