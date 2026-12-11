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
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { Eye, Star } from "lucide";
import type { IconNode } from "lucide";

import { answerable } from "../../catalog.ts";
import { GetCompany } from "../../company.ts";
import { GetOverview, listedIn } from "../../overview.ts";
import { NO_PREFS, Prefs, PrefsEvent } from "../../prefs.ts";
import {
  JOB_FILTERS,
  JOB_FILTER_ROW,
  JobsRoute,
  clearFilters,
  filtered,
  goToPage,
  list,
  setFilter,
} from "../../routes.ts";
import {
  IconToggle,
  Pager,
  SearchField,
  Slider,
  SortMenu,
  TextButton,
  Toggle,
  focus,
} from "../../ui/controls.ts";
import { companyCount, count, counted } from "../../ui/format.ts";
import { CompanyGroup, JobRows, JobTitle, JobUndo } from "../../ui/lists.ts";
import { flat, menusFor, named } from "../../ui/menu.ts";
import { FilterBand, Results } from "../../ui/page.ts";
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

const tally = (found: JobGroups) =>
  `${counted(found.jobs, "job")} at ${companyCount(found.companies)}`;

const Undo = Schema.Struct({
  keys: Schema.Array(Schema.String),
  visit: Schema.Int,
});

const undoable = ({ keys, visit }: typeof Undo.Type, now: number) =>
  visit === now ? keys : [];

const JobsMessage = UiSchema.TaggedEnum({
  ChangedFilter: { name: Schema.Literals(JOB_FILTERS), value: Schema.String },
  ClickedFilters: {},
  ClickedMore: { rows: Schema.Int, slug: Schema.String },
  ClickedPage: { page: Schema.Int },
  ClickedSave: { key: Schema.String },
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
    filtering: filtered($.props.route.search, JOB_FILTER_ROW),
    shown: {},
    undo: { keys: [], visit: $.props.visit },
  }),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
    ClickedFilters: ($) =>
      $.model.filtering
        ? $.evolve({ filtering: false }).run(
            clearFilters($.props.route, JOB_FILTER_ROW)
          )
        : $.evolve({ filtering: true }),
    ClickedMore: ($, { rows, slug }) =>
      $.evolve({ shown: { ...$.model.shown, [slug]: rows } }),
    ClickedPage: ($, { page }) => $.run(goToPage($.props.route, page)),
    ClickedSave: ($, { key }) => $.emit(PrefsEvent.ToggledSaved({ key })),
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
  view: (h, { filtering, undo }) => {
    const { prefs, route, visit } = h.props;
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
    const menu = menusFor(h, search, set);
    const fallback = toJobQuery({ ...search, sort: undefined }, NO_PREFS).sort;
    const only = (pick: "hidden" | "saved", icon: IconNode) => {
      const on = search.only === pick;
      const none = prefs[pick].length === 0 && !on;
      return IconToggle(
        h,
        none ? `No ${pick} jobs yet` : `Only ${pick} jobs`,
        icon,
        on,
        JobsMessage.ChangedFilter({ name: "only", value: on ? "" : pick })
      ).disabled(none);
    };

    return h.main(
      FilterBand(
        h,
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
        {
          menus: [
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
            ),
          ],
          open: filtering,
          settings: [
            only("saved", Star),
            only("hidden", Eye),
            SortMenu(
              h,
              SORTS.filter((order) => order !== "relevance" || search.q)
                .toSorted(
                  (a, b) => Number(b === fallback) - Number(a === fallback)
                )
                .map((order) => [order, SORT_NAMES[order]] as const),
              toJobQuery(search, NO_PREFS).sort,
              set("sort")
            ),
          ],
          toggle: JobsMessage.ClickedFilters(),
        }
      ),
      Results(h, jobs, {
        list: (found) => [
          h.div.class("groups").children(
            found.groups.map(({ company, rows, total }) => {
              const more = Math.min(PAGE_SIZE, total - rows.length);
              return CompanyGroup(h, company, investors, [
                JobRows(h, {
                  hiding: {
                    hidden: prefs.hidden,
                    onToggle: (key) => JobsMessage.ToggledHidden({ key }),
                    undo: undoable(undo, visit),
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
