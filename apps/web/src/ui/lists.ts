import type { CompanyRef, Investor, JobRow } from "@portfolio/core/domain";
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
import { ago, titled } from "./format.ts";

export const InvestorMarks = <M>(
  h: Html.H<M>,
  investors: readonly Investor[],
  route: "Companies" | "Jobs",
  ...kinds: readonly string[]
) =>
  h.span.class("marks", "tips", ...kinds).children(
    investors.map((investor) =>
      h.a
        .key(investor.slug)
        .attrs({
          "aria-label": investor.name,
          href: AppRoute[route].href({ search: { inv: investor.slug } }),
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

export const JobRows = <M>(
  h: Html.H<M>,
  {
    hiding,
    hour,
    live,
    onSave,
    rows,
    saved,
  }: {
    readonly hiding?: {
      readonly hidden: readonly string[];
      readonly onToggle: (key: string) => M;
      readonly undo: readonly string[];
    };
    readonly hour: number | null;
    readonly live: boolean;
    readonly onSave: (key: string) => M;
    readonly rows: readonly JobRow[];
    readonly saved: readonly string[];
  }
) =>
  Rows(
    h,
    "job",
    rows,
    (row) => row.key,
    (row) =>
      hiding?.undo.includes(row.key)
        ? [
            h.p
              .class("undo", "soft")
              .children(
                h.span(`Hidden: ${row.title}`),
                TextButton(h, "Undo", hiding.onToggle(row.key)).ref(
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
                        hiding.onToggle(row.key)
                      ),
                  ]
                )
            ),
            h.span
              .class("where", "soft")
              .children(
                [titled(row.workplace), row.location]
                  .filter(Boolean)
                  .join(" · ")
              ),
            h.span.class("pay").children(row.salary),
            h.span.class("age", "soft", "end").children(ago(row.posted, hour)),
          ]
  );

export const CompanyGroup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  {
    company,
    description,
    investors,
    onHover,
  }: {
    readonly company: CompanyRef;
    readonly description: string | undefined;
    readonly investors: readonly Investor[];
    readonly onHover: M;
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
            .on("pointerenter", onHover)
            .children(Logo(h, company, 48), company.name)
        ),
        InvestorMarks(
          h,
          investors.filter(({ slug }) => company.investors.includes(slug)),
          "Jobs",
          "flush"
        )
      ),
      children
    );
