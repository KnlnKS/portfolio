import {
  FUNCTIONS,
  GROUPS_PER_PAGE,
  LEVELS,
  PAGE_SIZE,
  STATUSES,
  WORKPLACES,
} from "@portfolio/core/domain";
import type { JobGroups } from "@portfolio/core/domain";
import { ALL_JOBS } from "@portfolio/core/jobs";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { answerable } from "../../catalog.ts";
import { GetCompany } from "../../company.ts";
import { GetOverview, listedIn } from "../../overview.ts";
import { Prefs, PrefsEvent } from "../../prefs.ts";
import {
  JOB_FILTERS,
  JobsRoute,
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
import type { IconName } from "../../ui/controls.ts";
import { companyCount, count, counted } from "../../ui/format.ts";
import { CompanyGroup, JobRows, JobTitle, JobUndo } from "../../ui/lists.ts";
import { alphabetical, menusFor, named } from "../../ui/menu.ts";
import { FilterBand, Results } from "../../ui/page.ts";
import { SearchJobs, sorting, toJobQuery } from "./query.ts";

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
  ClickedMore: { rows: Schema.Int, slug: Schema.String },
  ClickedPage: { page: Schema.Int },
  ClickedSave: { key: Schema.String },
  Hovered: { slug: Schema.String },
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
    hovered: Schema.String,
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
    about: {
      args: ({ model: { hovered } }) =>
        hovered ? { slug: hovered } : undefined,
      debounce: "150 millis",
      query: GetCompany,
    },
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
  ],
  init: ($) => ({
    hovered: "",
    shown: {},
    undo: { keys: [], visit: $.props.visit },
  }),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
    ClickedMore: ($, { rows, slug }) =>
      $.evolve({ shown: { ...$.model.shown, [slug]: rows } }),
    ClickedPage: ($, { page }) => $.run(goToPage($.props.route, page)),
    ClickedSave: ($, { key }) => $.emit(PrefsEvent.ToggledSaved({ key })),
    Hovered: ($, { slug }) => $.evolve({ hovered: slug }),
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
  view: (h, { undo }) => {
    const { live, prefs, route, visit } = h.props;
    const { search } = route;
    const { about, jobs } = h.queries;
    const described = AsyncResult.isSuccess(about)
      ? about.value?.company
      : undefined;
    const employer =
      (AsyncResult.isSuccess(h.queries.company) &&
        h.queries.company.value?.company.name) ||
      search.company;
    const investors = listedIn(
      h.queries.overview,
      (loaded) => loaded.investors
    );
    const counts = AsyncResult.isSuccess(jobs) ? jobs.value.counts : undefined;
    const menu = menusFor(h, search, set, live);
    const { fallback, orders, sort } = sorting(search);
    const only = (pick: keyof Prefs, icon: IconName, ...kinds: string[]) => {
      const on = search.only === pick;
      const none = prefs[pick].length === 0 && !on;
      return IconToggle(
        h,
        none ? `No ${pick} jobs yet` : `Toggle ${pick} jobs`,
        on && pick === "hidden" ? "hide" : icon,
        on,
        JobsMessage.ChangedFilter({ name: "only", value: on ? "" : pick }),
        ...kinds
      ).disabled(none);
    };

    return h.main(
      FilterBand(h, {
        key: "filters",
        props: { route },
        slots: {
          search: SearchField(h, {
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
          menus: [
            search.company &&
              Toggle(h, `At ${employer}`, search.company, set("company")),
            menu(
              "loc",
              "Location",
              listedIn(h.queries.overview, (loaded) => loaded.places),
              { search: true }
            ),
            menu(
              "inv",
              "Investor",
              alphabetical(investors, counts?.investors),
              {
                excludes: true,
                search: true,
              }
            ),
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
          settings: [
            only("saved", "star", "save"),
            only("hidden", "eye"),
            SortMenu(h, SORT_NAMES, orders, sort, fallback, set("sort")),
          ],
        },
      }),
      Results(h, jobs, {
        list: (found) => [
          h.div.class("groups").children(
            found.groups.map(({ company, rows, total }) => {
              const more = Math.min(PAGE_SIZE, total - rows.length);
              return CompanyGroup(
                h,
                {
                  company,
                  description:
                    described?.slug === company.slug
                      ? described.description
                      : undefined,
                  investors,
                  onHover: JobsMessage.Hovered({ slug: company.slug }),
                },
                [
                  JobRows(h, {
                    hiding: {
                      hidden: prefs.hidden,
                      onToggle: (key) => JobsMessage.ToggledHidden({ key }),
                      undo: undoable(undo, visit),
                    },
                    live,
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
                ]
              );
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
