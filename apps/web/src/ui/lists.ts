import type { CompanyRef, Investor, Postings } from "@portfolio/core/domain";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import type { JobTarget } from "../events.ts";
import type { Prefs } from "../prefs.ts";
import { AppRoute, postingPath } from "../routes.ts";
import {
  ExternalLink,
  IconToggle,
  Logo,
  SaveButton,
  TextButton,
} from "./controls.ts";
import { ago, count, titled } from "./format.ts";

export const InvestorMarks = <M>(
  h: Html.H<M>,
  investors: readonly Investor[],
  href: (slug: string) => string,
  ...kinds: readonly string[]
) =>
  h.span.class("marks", "tips", ...kinds).children(
    investors.map((investor) =>
      h.a
        .key(investor.slug)
        .attrs({
          "aria-label": investor.name,
          href: href(investor.slug),
        })
        .children(Logo(h, investor, 32))
    )
  );

export const Rows = <M, A, C extends View.Children<M>>(
  h: Html.H<M>,
  kind: "company" | "job",
  rows: readonly A[],
  cells: (row: A) => C
) =>
  h.ol
    .class("rows")
    .children(
      rows.map((row) => h.li.class("row", `${kind}-row`).children(cells(row)))
    );

export const JobTitle = Html.ref("JobTitle", "a");
export const JobUndo = Html.ref("JobUndo", "button");

const listed = (list: readonly string[], target: JobTarget | null) =>
  target !== null && list.includes(target.requisition);

const unfolded = (rows: readonly Postings[], opened: readonly string[]) =>
  rows.flatMap((postings): readonly Postings[] =>
    opened.includes(postings[0].key)
      ? postings.map((posting) => [posting])
      : [postings]
  );

export const JobRows = <M>(
  h: Html.H<M>,
  {
    held,
    hour,
    live,
    mode,
    onHide,
    onIdentify,
    onOpen,
    onSave,
    opened,
    prefs,
    rows,
  }: {
    readonly held?: Readonly<Record<string, string>> | undefined;
    readonly hour: number | null;
    readonly live: boolean;
    readonly mode: "jobs" | "company" | "hidden";
    readonly onHide: (target: JobTarget) => M;
    readonly onIdentify?: (action: { key: string; list: keyof Prefs }) => M;
    readonly onOpen: (key: string) => M;
    readonly onSave: (target: JobTarget) => M;
    readonly opened: readonly string[];
    readonly prefs: Prefs;
    readonly rows: readonly Postings[];
  }
) =>
  Rows(h, "job", unfolded(rows, opened), (postings) => {
    const [row] = postings;
    const { key, title } = row;
    const requisition = row.requisition ?? held?.[key] ?? null;
    const target = requisition === null ? null : { key, requisition };
    const action = (list: keyof Prefs) =>
      target
        ? (list === "saved" ? onSave : onHide)(target)
        : onIdentify?.({ key, list });
    const hidden = listed(prefs.hidden, target);
    const removed = hidden ? mode === "jobs" : mode === "hidden";
    if (target && removed) {
      return [
        h.p
          .class("undo", "soft")
          .children(
            h.span(`${hidden ? "Hidden" : "Unhidden"}: ${title}`),
            TextButton(h, "Undo", onHide(target)).ref(JobUndo.at(key))
          ),
      ];
    }
    const saved = listed(prefs.saved, target);
    return [
      h.div.class("name").children(
        ExternalLink(h, row.url ?? postingPath(key), title, "title").ref(
          JobTitle.at(key)
        ),
        postings.length > 1
          ? TextButton(
              h,
              `View ${count(postings.length)} postings`,
              onOpen(key),
              "postings"
            )
          : h.span
              .class("tips", hidden && "hidden-job")
              .attr("style", `--buttons: ${mode === "company" ? 1 : 2}`)
              .children(
                live && [
                  !hidden && SaveButton(h, saved, action("saved")).key("save"),
                  (hidden || (!saved && mode !== "company")) &&
                    IconToggle(
                      h,
                      hidden ? "Unhide" : "Hide",
                      "hide",
                      hidden,
                      action("hidden")
                    ).key("hide"),
                ]
              )
      ),
      h.span
        .class("where", "soft")
        .children(
          [titled(row.workplace), row.location].filter(Boolean).join(" · ")
        ),
      h.span.class("pay").children(row.salary),
      h.span.class("age", "soft", "end").children(ago(row.posted, hour)),
    ];
  });

export const CompanyGroup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  {
    backedBy,
    company,
    description,
    investors,
    onReach,
    reached,
  }: {
    readonly backedBy: (slug: string) => string;
    readonly company: CompanyRef;
    readonly description: string | undefined;
    readonly investors: readonly Investor[];
    readonly onReach: M;
    readonly reached: boolean;
  },
  children: C
) =>
  h.section.class("group").children(
    h.header
      .key(company.slug)
      .class("group-head")
      .children(
        h.h2.class("tips").children(
          h.a
            .attrs({
              "aria-description": description || undefined,
              href: AppRoute.Company.href({ params: { slug: company.slug } }),
            })
            .on("focus", onReach)
            .on("pointerenter", onReach)
            .children(Logo(h, company, 48, reached), company.name)
        ),
        InvestorMarks(
          h,
          investors.filter(({ slug }) => company.investors.includes(slug)),
          backedBy,
          "flush"
        )
      ),
    children
  );
