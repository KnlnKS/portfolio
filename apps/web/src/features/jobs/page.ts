import {
  CompanyRef,
  GROUPS_PER_PAGE,
  LEVELS,
  PAGE_SIZE,
  PAY_FLOORS,
  POSTED_DAYS,
  SORTS,
  STATUSES,
  VISIBLE_FUNCTIONS,
  WORKPLACES,
} from "@portfolio/core/domain";
import type { JobGroups } from "@portfolio/core/domain";
import { ALL_JOBS, PREF_LISTS } from "@portfolio/core/jobs";
import type { Overview } from "@portfolio/core/jobs";
import { JOB_INDEX } from "@portfolio/core/snapshot";
import { Layer, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { answerable } from "../../catalog.ts";
import { GetCompany, nameOf } from "../../company.ts";
import { JobTarget, PageEvent } from "../../events.ts";
import { GetOverview, listedIn } from "../../overview.ts";
import { Prefs } from "../../prefs.ts";
import {
  JOB_FILTERS,
  JobsRoute,
  backedBy,
  goToPage,
  list,
  setFilter,
  sorting,
} from "../../routes.ts";
import {
  IconToggle,
  Pager,
  RadioMenu,
  SortMenu,
  TextButton,
  focus,
} from "../../ui/controls.ts";
import { companyCount, count, counted, titled } from "../../ui/format.ts";
import { CompanyGroup, JobRows, JobTitle, JobUndo } from "../../ui/lists.ts";
import {
  chipsFor,
  counting,
  flat,
  menusFor,
  named,
  pickedIn,
} from "../../ui/menu.ts";
import { FilterBand, Results } from "../../ui/page.ts";
import { IdentifyJob, SearchJobs, toJobQuery } from "./query.ts";

const PAY = [
  { name: "Any salary", slug: "" },
  ...PAY_FLOORS.map((floor) => ({
    name: `$${floor}k minimum`,
    slug: `${floor}`,
  })),
];

const SINCE = {
  1: "Past day",
  3: "Past 3 days",
  7: "Past week",
  30: "Past month",
} as const;

const POSTED = [
  { name: "Any time", slug: "" },
  ...POSTED_DAYS.map((days) => ({ name: SINCE[days], slug: `${days}` })),
];

const choicesOf = <E>(
  overview: AsyncResult.AsyncResult<Overview, E>,
  counts?: JobGroups["counts"]
) => ({
  loc: counting(
    listedIn(overview, ({ places }) => places),
    counts?.places
  ),
  inv: flat(
    listedIn(overview, ({ investors }) => investors),
    counts?.investors
  ),
  wp: named(WORKPLACES, counts?.workplace),
  fn: named(VISIBLE_FUNCTIONS, counts?.fn),
  level: named(LEVELS, counts?.level),
  pay: flat(PAY, counts?.pay),
  days: flat(POSTED, counts?.days),
  status: named(STATUSES, counts?.status),
});

const titleOf = (
  search: (typeof JobsRoute.Type)["search"],
  employer: string,
  choices: ReturnType<typeof choicesOf>
) =>
  [
    search.q,
    employer,
    ...pickedIn(named(PREF_LISTS), list(search.only)),
    ...Struct.keys(choices).flatMap((name) =>
      pickedIn(choices[name], list(search[name]))
    ),
  ]
    .filter(Boolean)
    .join(", ") || "Jobs at venture-backed companies";

const TITLES = {
  days: "Date posted",
  fn: "Function",
  inv: "Investor",
  level: "Level",
  loc: "Location",
  pay: "Minimum salary",
  status: "Status",
  wp: "Workplace",
} as const;

const SORT_NAMES = {
  newest: "Newest first",
  relevance: "Most relevant first",
  salary: "Highest min salary",
} as const;

const tally = (found: JobGroups) =>
  `${counted(found.jobs, "job")} at ${companyCount(found.companies)}`;

const Held = Schema.Struct({
  jobs: Schema.Record(Schema.String, Schema.String),
  visit: Schema.Int,
});

const heldOn = ({ jobs, visit }: typeof Held.Type, now: number) =>
  visit === now ? jobs : undefined;

const holding = (
  held: typeof Held.Type,
  visit: number,
  { key, requisition }: JobTarget
) => ({
  jobs: { ...heldOn(held, visit), [key]: requisition },
  visit,
});

const JobsMessage = UiSchema.TaggedEnum({
  ChangedFilter: { name: Schema.Literals(JOB_FILTERS), value: Schema.String },
  ClickedMore: { rows: Schema.Int, slug: Schema.String },
  OpenedPostings: { key: Schema.String },
  ClickedPage: { page: Schema.Int },
  Identify: { key: Schema.String, list: Schema.Literals(PREF_LISTS) },
  Unavailable: { visit: Schema.Int },
  ClickedSave: JobTarget.fields,
  Reached: { company: CompanyRef },
  ToggledHidden: JobTarget.fields,
});

const set =
  (name: (typeof JOB_FILTERS)[number]) =>
  ({ value }: { readonly value: string }) =>
    JobsMessage.ChangedFilter({ name, value });

const jobsAtCompany = (
  h: Html.H<typeof JobsMessage.Type>,
  rows: JobGroups["groups"][number]["rows"],
  hour: number | null,
  live: boolean,
  hidden: boolean,
  held: typeof Held.Type.jobs | undefined,
  opened: readonly string[],
  prefs: Prefs
) =>
  JobRows(h, {
    hour,
    live,
    held,
    mode: hidden ? "hidden" : "jobs",
    onHide: JobsMessage.ToggledHidden,
    onOpen: (key) => JobsMessage.OpenedPostings({ key }),
    onSave: JobsMessage.ClickedSave,
    onIdentify: JobsMessage.Identify,
    opened,
    rows,
    prefs,
  });

const JobsPageNoDeps = Html.component({
  events: PageEvent,
  message: JobsMessage,
  model: Schema.Struct({
    opened: Schema.Array(Schema.String),
    shown: Schema.Record(Schema.String, Schema.Int),
    held: Held,
    failed: Schema.NullOr(Schema.Int),
  }),
  name: "JobsPage",
  props: Schema.Struct({
    hour: Schema.NullOr(Schema.Int),
    live: Schema.Boolean,
    prefs: Prefs,
    reached: Schema.NullOr(CompanyRef),
    route: JobsRoute,
    visit: Schema.Int,
  }),
  queries: {
    about: {
      args: ({ props: { reached } }) =>
        reached ? { slug: reached.slug } : undefined,
      debounce: "150 millis",
      query: GetCompany,
    },
    company: {
      args: ({ props: { route } }) =>
        route.search.company ? { slug: route.search.company } : undefined,
      query: GetCompany,
    },
    jobs: {
      args: ({ model, props: { live, prefs, route, visit } }) =>
        answerable(
          live,
          toJobQuery(
            route.search,
            prefs,
            model.shown,
            Object.keys(heldOn(model.held, visit) ?? {})
          ),
          ALL_JOBS
        ),
      query: SearchJobs,
    },
    overview: { args: () => ({}), query: GetOverview },
  },
}).make({
  head: ({ props: { route }, queries }) => [
    Head.title(
      titleOf(
        route.search,
        nameOf(queries.company, route.search.company ?? ""),
        choicesOf(queries.overview)
      )
    ),
  ],
  init: ($) => ({
    opened: [],
    shown: {},
    failed: null,
    held: { jobs: {}, visit: $.props.visit },
  }),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
    ClickedMore: ($, { rows, slug }) =>
      $.evolve({ shown: { ...$.model.shown, [slug]: rows } }),
    OpenedPostings: ($, { key }) =>
      $.evolve({ opened: [...$.model.opened, key] }).run(
        focus(JobTitle.at(key))
      ),
    ClickedPage: ($, { page }) => $.run(goToPage($.props.route, page)),
    Identify: ($, { key, list: preference }) => {
      const { visit } = $.props;
      const apply =
        preference === "saved"
          ? JobsMessage.ClickedSave
          : JobsMessage.ToggledHidden;
      return $.evolve({ failed: null }).run(
        IdentifyJob.make({ key }).pipe(
          Command.map((requisition) =>
            requisition === null
              ? JobsMessage.Unavailable({ visit })
              : apply({ key, requisition })
          )
        )
      );
    },
    Unavailable: ($, { visit }) => $.evolve({ failed: visit }),
    ClickedSave: ($, target) =>
      ($.props.route.search.only === "saved"
        ? $.evolve({ held: holding($.model.held, $.props.visit, target) })
        : $
      ).emit(PageEvent.ToggledSaved({ requisition: target.requisition })),
    Reached: ($, { company }) => $.emit(PageEvent.ReachedCompany({ company })),
    ToggledHidden: ($, target) => {
      const { key, requisition } = target;
      const { prefs, route, visit } = $.props;
      const hidden = prefs.hidden.includes(requisition);
      const hiddenOnly = route.search.only === "hidden";
      return $.evolve({ held: holding($.model.held, visit, target) })
        .emit(PageEvent.ToggledHidden({ requisition }))
        .run(
          hidden === hiddenOnly
            ? focus(JobUndo.at(key))
            : focus(JobTitle.at(key))
        );
    },
  },
  view: (h, { opened, failed, held }) => {
    const { hour, live, prefs, reached, route } = h.props;
    const { search } = route;
    const { about, jobs } = h.queries;
    const described = AsyncResult.isSuccess(about)
      ? about.value?.company
      : undefined;
    const investors = listedIn(
      h.queries.overview,
      (loaded) => loaded.investors
    );
    const counts = AsyncResult.isSuccess(jobs) ? jobs.value.counts : undefined;
    const choices = choicesOf(h.queries.overview, counts);
    const menu = menusFor(h, search, set, live);
    const { fallback, orders } = sorting(SORTS, search);
    const only = (pick: keyof Prefs) => {
      const on = search.only === pick;
      const total = counts?.only[pick];
      const none =
        !on && (prefs[pick].length === 0 || (!jobs.waiting && total === 0));
      const icons = { saved: "star", hidden: on ? "hide" : "eye" } as const;
      const label =
        total === undefined
          ? titled(pick)
          : `${titled(pick)} (${count(total)})`;
      return IconToggle(
        h,
        label,
        icons[pick],
        on,
        none ? undefined : set("only")({ value: on ? "" : pick }),
        true
      ).attr("aria-disabled", `${none}`);
    };

    return h.main(
      FilterBand(h, {
        key: "filters",
        props: {
          autofocus: true,
          chips: [
            ...(search.company
              ? [
                  {
                    filter: "company",
                    id: "company",
                    name: `At ${nameOf(h.queries.company, search.company)}`,
                    rest: "",
                  },
                ]
              : []),
            ...chipsFor(search, choices),
          ],
          hint: "Search jobs",
          route,
          title: "Search titles and companies",
        },
        slots: {
          menus: [
            menu("loc", TITLES.loc, choices.loc, { search: true }),
            menu("wp", TITLES.wp, choices.wp),
            menu("fn", TITLES.fn, choices.fn),
            menu("level", TITLES.level, choices.level),
            RadioMenu(h, TITLES.pay, choices.pay, search.pay, live, set("pay")),
            RadioMenu(
              h,
              TITLES.days,
              choices.days,
              search.days,
              live,
              set("days")
            ),
            menu("inv", TITLES.inv, choices.inv, { search: true }),
            menu("status", TITLES.status, choices.status),
          ],
        },
      }),
      Results(h, jobs, {
        route,
        counted: (total) => counted(total, "job"),
        names: {
          ...TITLES,
          company: nameOf(h.queries.company, search.company ?? ""),
          only: `the ${search.only} list`,
          q: `“${search.q}”`,
        },
        index: JOB_INDEX,
        list: (found) => [
          failed === h.props.visit &&
            h.p
              .attr("role", "alert")
              .children("Could not update this job. Reload and try again."),
          h.div.class("groups").children(
            found.groups.map(({ company, rows, total }) => {
              const more = Math.min(PAGE_SIZE, total - rows.length);
              return CompanyGroup(
                h,
                {
                  backedBy: (slug) => backedBy(route, slug),
                  company,
                  description:
                    described?.slug === company.slug
                      ? described.description
                      : undefined,
                  investors,
                  onReach: JobsMessage.Reached({ company }),
                  reached: reached?.slug === company.slug,
                },
                [
                  h.lazy(
                    jobsAtCompany,
                    rows,
                    hour,
                    live,
                    search.only === "hidden",
                    heldOn(held, h.props.visit),
                    opened,
                    prefs
                  ),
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
        settings: [
          ...PREF_LISTS.map(only),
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
        tally,
        things: "jobs",
        total: (found) => found.jobs,
      })
    );
  },
});

export const JobsPage = JobsPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      GetCompany.layer,
      IdentifyJob.layer,
      GetOverview.layer,
      SearchJobs.layer
    )
  )
);
