import type { CompanyRef, Investor, JobRow } from "@portfolio/core/domain";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { AppRoute } from "../routes.ts";
import { HideButton, SaveButton } from "./controls.ts";
import { ago, titled } from "./format.ts";

export const Logo = <M>(
  h: Html.H<M>,
  domain: string,
  size: 24 | 32 | 48 | 64,
  alt = ""
) =>
  h.img.class("logo").attrs({
    alt,
    decoding: "async",
    height: `${size}`,
    loading: "lazy",
    src: `https://www.google.com/s2/favicons?sz=${size > 32 ? 128 : 64}&domain=${domain}`,
    width: `${size}`,
  });

export const InvestorMarks = <M>(
  h: Html.H<M>,
  backers: readonly string[],
  investors: readonly Investor[]
) =>
  h.div.class("marks").children(
    investors
      .filter(({ slug }) => backers.includes(slug))
      .map(({ domain, name, slug }) =>
        h.a
          .key(slug)
          .attrs({
            href: AppRoute.Jobs.href({ search: { inv: slug } }),
            title: name,
          })
          .children(Logo(h, domain, 32, name))
      )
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

export const JobRows = <M>(
  h: Html.H<M>,
  options: {
    readonly onHide?: (key: string) => M;
    readonly onSave: (key: string) => M;
    readonly rows: readonly JobRow[];
    readonly saved: readonly string[];
  }
) =>
  Rows(
    h,
    "job",
    options.rows,
    (row) => row.key,
    (row) => [
      h.div.class("name").children(
        h.a
          .class("title")
          .attr("href", AppRoute.Job.href({ params: { key: row.key } }))
          .children(row.title),
        h.span
          .class("tips")
          .children(
            SaveButton(
              h,
              options.saved.includes(row.key),
              options.onSave(row.key)
            ),
            options.onHide && HideButton(h, options.onHide(row.key))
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
