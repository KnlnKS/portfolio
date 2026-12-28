import type { CompanyRef, Investor, Postings } from "@portfolio/core/domain";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import { AppRoute } from "../routes.ts";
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
  key: (row: A) => string,
  cells: (row: A) => C
) =>
  h.ol
    .class("rows")
    .children(
      rows.map((row) =>
        h.li.key(key(row)).class("row", `${kind}-row`).children(cells(row))
      )
    );

export const JobTitle = Html.ref("JobTitle", "a");
export const JobUndo = Html.ref("JobUndo", "button");

const unfolded = (rows: readonly Postings[], opened: readonly string[]) =>
  rows.flatMap((postings): readonly Postings[] =>
    opened.includes(postings[0].key)
      ? postings.map((posting) => [posting])
      : [postings]
  );

export const JobRows = <M>(
  h: Html.H<M>,
  {
    hiding,
    hour,
    live,
    onOpen,
    onSave,
    opened,
    rows,
    saved,
  }: {
    readonly hiding?: {
      readonly hidden: readonly string[];
      readonly onToggle: (keys: readonly string[]) => M;
      readonly listed: boolean;
    };
    readonly hour: number | null;
    readonly live: boolean;
    readonly onOpen: (key: string, next: string) => M;
    readonly onSave: (key: string) => M;
    readonly opened: readonly string[];
    readonly rows: readonly Postings[];
    readonly saved: readonly string[];
  }
) =>
  Rows(
    h,
    "job",
    unfolded(rows, opened),
    ([row]) => row.key,
    (postings) => {
      const [row, next] = postings;
      const keys = postings.map(({ key }) => key);
      return hiding && !hiding.listed && hiding.hidden.includes(row.key)
        ? [
            h.p
              .class("undo", "soft")
              .children(
                h.span(`Hidden: ${row.title}`),
                TextButton(h, "Undo", hiding.onToggle(keys)).ref(
                  JobUndo.at(row.key)
                )
              ),
          ]
        : [
            h.div.class("name").children(
              ExternalLink(h, row.url, row.title, "title").ref(
                JobTitle.at(row.key)
              ),
              h.span
                .class("tips")
                .attr("style", `--buttons: ${hiding ? 2 : 1}`)
                .children(
                  live && [
                    SaveButton(h, saved.includes(row.key), onSave(row.key)),
                    hiding &&
                      IconToggle(
                        h,
                        hiding.hidden.includes(row.key) ? "Unhide" : "Hide",
                        "hide",
                        hiding.hidden.includes(row.key),
                        hiding.onToggle(keys)
                      ),
                  ]
                )
            ),
            h.span
              .class("where", "soft")
              .children(
                h.span(
                  [titled(row.workplace), row.location]
                    .filter(Boolean)
                    .join(" · ")
                ),
                next &&
                  TextButton(
                    h,
                    `+${count(postings.length - 1)} more`,
                    onOpen(row.key, next.key)
                  )
              ),
            h.span.class("pay").children(row.salary),
            h.span.class("age", "soft", "end").children(ago(row.posted, hour)),
          ];
    }
  );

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
  h.section
    .key(company.slug)
    .class("group")
    .children(
      h.header.class("group-head").children(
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
