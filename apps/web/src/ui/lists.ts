import type { CompanyRef, Investor, JobRow } from "@portfolio/core/domain";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { EyeOff } from "lucide";

import { AppRoute } from "../routes.ts";
import { IconToggle, Logo, SaveButton, TextButton } from "./controls.ts";
import { ago, titled } from "./format.ts";

const InvestorMarks = <M>(
  h: Html.H<M>,
  backers: readonly string[],
  investors: readonly Investor[]
) =>
  h.div.class("marks", "tips", "flush").children(
    investors
      .filter(({ slug }) => backers.includes(slug))
      .map(({ domain, name, slug }) =>
        h.a
          .key(slug)
          .attrs({
            "aria-label": name,
            href: AppRoute.Jobs.href({ search: { inv: slug } }),
          })
          .children(Logo(h, domain, 32))
      )
  );

export const InvestorLinks = <M>(
  h: Html.H<M>,
  investors: readonly Investor[],
  route: "Companies" | "Jobs"
) =>
  investors.map(({ domain, name, slug }) =>
    h.a
      .key(slug)
      .attr("href", AppRoute[route].href({ search: { inv: slug } }))
      .children(Logo(h, domain, 24), name)
  );

export const Rows = <M, A, C extends View.Children<M>>(
  h: Html.H<M>,
  kind: "company" | "investor" | "job",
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
    onSave,
    rows,
    saved,
  }: {
    readonly hiding?: {
      readonly hidden: readonly string[];
      readonly onToggle: (key: string) => M;
      readonly undo: readonly string[];
    };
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
              h.a
                .class("title")
                .ref(JobTitle.at(row.key))
                .attr("href", AppRoute.Job.href({ params: { key: row.key } }))
                .children(row.title),
              h.span
                .class("tips")
                .children(
                  SaveButton(h, saved.includes(row.key), onSave(row.key)),
                  hiding &&
                    IconToggle(
                      h,
                      hiding.hidden.includes(row.key) ? "Unhide" : "Hide",
                      EyeOff,
                      hiding.hidden.includes(row.key),
                      hiding.onToggle(row.key)
                    )
                )
            ),
            h.span
              .class("where", "soft")
              .children(
                [row.workplace && titled(row.workplace), row.location]
                  .filter(Boolean)
                  .join(" · ")
              ),
            h.span.class("pay").children(row.salary),
            h.span.class("age", "soft", "end").children(ago(row.age)),
          ]
  );

export const CompanyGroup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  company: CompanyRef,
  investors: readonly Investor[],
  children: C
) =>
  h.section
    .key(company.slug)
    .class("group")
    .children(
      h.header
        .class("group-head")
        .children(
          Logo(h, company.domain, 48),
          h.h2(
            h.a
              .attr(
                "href",
                AppRoute.Company.href({ params: { slug: company.slug } })
              )
              .children(company.name)
          ),
          InvestorMarks(h, company.investors, investors)
        ),
      children
    );
