import {
  CompanyRef,
  FUNCTIONS,
  GROUPS_PER_PAGE,
  LEVELS,
  PAGE_SIZE,
  PAY_FLOORS,
  POSTED_DAYS,
  STATUSES,
  WORKPLACES,
  linked,
} from "@portfolio/core/domain";
import type { JobGroups } from "@portfolio/core/domain";
import { ALL_JOBS } from "@portfolio/core/jobs";
import type { Overview } from "@portfolio/core/jobs";
import { JOB_INDEX } from "@portfolio/core/snapshot";
import { Layer, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { answerable } from "../../catalog.ts";
import { GetCompany, GetLinks, nameOf } from "../../company.ts";
import { PageEvent } from "../../events.ts";
import { GetOverview, listedIn } from "../../overview.ts";
import { Prefs } from "../../prefs.ts";
import {
  AppRoute,
  JOB_FILTERS,
  JobsRoute,
  backedBy,
  goToPage,
  list,
  setFilter,
} from "../../routes.ts";
import {
  IconToggle,
  Pager,
  RadioMenu,
  SortMenu,
  TextButton,
  focus,
} from "../../ui/controls.ts";
import type { IconName } from "../../ui/controls.ts";
import { companyCount, count, counted } from "../../ui/format.ts";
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
import { PREF_LISTS, SearchJobs, sorting, toJobQuery } from "./query.ts";

const PAY = [
  { name: "Any salary", slug: "" },
  ...PAY_FLOORS.map((floor) => ({ name: `$${floor}k+`, slug: `${floor}` })),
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
  only: named(PREF_LISTS),
  loc: counting(
    listedIn(overview, ({ places }) => places),
    counts?.places
  ),
  inv: flat(
    listedIn(overview, ({ investors }) => investors),
    counts?.investors
  ),
  wp: named(WORKPLACES, counts?.workplace),
  fn: named(FUNCTIONS, counts?.fn),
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
  pay: "Salary",
  status: "Status",
  wp: "Workplace",
} as const;

const SORT_NAMES = {
  newest: "Newest first",
  relevance: "Most relevant first",
  salary: "Highest salary first",
} as const;

const tally = (found: JobGroups) =>
  `${counted(found.jobs, "job")} at ${companyCount(found.companies)}`;

const unlinked = <E>(jobs: AsyncResult.AsyncResult<JobGroups, E>) =>
  (AsyncResult.isSuccess(jobs) ? jobs.value.groups : []).flatMap(
    ({ company: { slug }, rows }) =>
      rows.flat().some(({ url }) => url === null) ? [{ slug }] : []
  );

const Held = Schema.Struct({
  keys: Schema.Array(Schema.String),
  visit: Schema.Int,
});

const heldOn = ({ keys, visit }: typeof Held.Type, now: number) =>
  visit === now ? keys : [];

const holding = (
  held: typeof Held.Type,
  visit: number,
  keys: readonly string[]
) => ({
  keys: [...new Set([...heldOn(held, visit), ...keys])],
  visit,
});

const JobsMessage = UiSchema.TaggedEnum({
  ChangedFilter: { name: Schema.Literals(JOB_FILTERS), value: Schema.String },
  ClickedMore: { rows: Schema.Int, slug: Schema.String },
  ClickedOthers: { key: Schema.String, next: Schema.String },
  ClickedPage: { page: Schema.Int },
  ClickedSave: { key: Schema.String },
  Reached: { company: CompanyRef },
  ToggledHidden: { keys: Schema.Array(Schema.String) },
});

const set =
  (name: (typeof JOB_FILTERS)[number]) =>
  ({ value }: { readonly value: string }) =>
    JobsMessage.ChangedFilter({ name, value });

const JobsPageNoDeps = Html.component({
  events: PageEvent,
  message: JobsMessage,
  model: Schema.Struct({
    opened: Schema.Array(Schema.String),
    shown: Schema.Record(Schema.String, Schema.Int),
    held: Held,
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
            heldOn(model.held, visit)
          ),
          ALL_JOBS
        ),
      query: SearchJobs,
    },
    links: {
      args: ({ queries: { jobs } }) => unlinked(jobs),
      debounce: "150 millis",
      queryMany: GetLinks,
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
    held: { keys: [], visit: $.props.visit },
  }),
  update: {
    ChangedFilter: ($, { name, value }) =>
      $.run(setFilter($.props.route, name, value)),
    ClickedMore: ($, { rows, slug }) =>
      $.evolve({ shown: { ...$.model.shown, [slug]: rows } }),
    ClickedOthers: ($, { key, next }) =>
      $.evolve({ opened: [...$.model.opened, key] }).run(
        focus(JobTitle.at(next))
      ),
    ClickedPage: ($, { page }) => $.run(goToPage($.props.route, page)),
    ClickedSave: ($, { key }) =>
      ($.props.route.search.only === "saved"
        ? $.evolve({ held: holding($.model.held, $.props.visit, [key]) })
        : $
      ).emit(PageEvent.ToggledSaved({ key })),
    Reached: ($, { company }) => $.emit(PageEvent.ReachedCompany({ company })),
    ToggledHidden: ($, { keys }) => {
      const { prefs, route, visit } = $.props;
      const [key = ""] = keys;
      const toggled = $.evolve({
        held: holding($.model.held, visit, keys),
      }).emit(PageEvent.ToggledHidden({ keys }));
      return route.search.only === "hidden"
        ? toggled
        : toggled.run(
            prefs.hidden.includes(key)
              ? focus(JobTitle.at(key))
              : focus(JobUndo.at(key))
          );
    },
  },
  view: (h, { opened }) => {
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
    const choices = choicesOf(
      h.queries.overview,
      AsyncResult.isSuccess(jobs) ? jobs.value.counts : undefined
    );
    const linkOf = (slug: string) => (key: string) =>
      Option.match(h.queries.links.get({ slug }), {
        onNone: () => null,
        onSome: ({ result }) =>
          AsyncResult.isInitial(result)
            ? null
            : (AsyncResult.getOrElse(result, () => null)?.[key] ??
              AppRoute.Company.href({ params: { slug } })),
      });
    const menu = menusFor(h, search, set, live);
    const { fallback, orders } = sorting(search);
    const only = (pick: keyof Prefs, icon: IconName, ...kinds: string[]) => {
      const on = search.only === pick;
      const none = prefs[pick].length === 0 && !on;
      return IconToggle(
        h,
        none ? `No ${pick} jobs yet` : `Toggle ${pick} jobs`,
        on && pick === "hidden" ? "hide" : icon,
        on,
        none ? undefined : set("only")({ value: on ? "" : pick }),
        ...kinds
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
                  JobRows(h, {
                    hiding: {
                      hidden: prefs.hidden,
                      onToggle: (keys) => JobsMessage.ToggledHidden({ keys }),
                      listed: search.only === "hidden",
                    },
                    hour,
                    live,
                    onOpen: (key, next) =>
                      JobsMessage.ClickedOthers({ key, next }),
                    onSave: (key) => JobsMessage.ClickedSave({ key }),
                    opened,
                    rows: linked(rows, linkOf(company.slug)),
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
        settings: [
          only("saved", "star", "save"),
          only("hidden", "eye"),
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
      GetLinks.layer,
      GetOverview.layer,
      SearchJobs.layer
    )
  )
);
