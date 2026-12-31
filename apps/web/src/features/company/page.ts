import { CompanyRef } from "@portfolio/core/domain";
import type { CompanyRow } from "@portfolio/core/domain";
import { logoPath } from "@portfolio/core/snapshot";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { GetCompany } from "../../company.ts";
import { JobTarget, PageEvent } from "../../events.ts";
import { Prefs } from "../../prefs.ts";
import { AppRoute, SITE } from "../../routes.ts";
import { ExternalLink, Logo, TextButton, focus } from "../../ui/controls.ts";
import { counted, titled } from "../../ui/format.ts";
import { InvestorMarks, JobRows, JobTitle } from "../../ui/lists.ts";
import { Heading, Missing } from "../../ui/page.ts";

const CompanyMessage = UiSchema.TaggedEnum({
  ClickedMore: {},
  OpenedPostings: { key: Schema.String },
  ClickedSave: JobTarget.fields,
  ClickedUnhide: JobTarget.fields,
});

const BRIEF = 160;

const sharedCompany = ({ description, domain, logo }: CompanyRow) => [
  ...(description
    ? [HtmlHead.meta({ content: description, name: "description" })]
    : []),
  ...(logo
    ? [
        HtmlHead.meta({
          content: `${SITE}/${logoPath(domain)}`,
          property: "og:image",
        }),
        HtmlHead.meta({ content: "summary", name: "twitter:card" }),
      ]
    : []),
];

const companiesBackedBy = (inv: string) =>
  AppRoute.Companies.href({ search: { inv } });

const CompanyPageNoDeps = Html.component({
  events: PageEvent,
  message: CompanyMessage,
  model: Schema.Struct({
    more: Schema.Boolean,
    opened: Schema.Array(Schema.String),
  }),
  name: "CompanyPage",
  props: Schema.Struct({
    hour: Schema.NullOr(Schema.Int),
    known: Schema.NullOr(CompanyRef),
    live: Schema.Boolean,
    prefs: Prefs,
    slug: Schema.String,
  }),
  queries: {
    detail: { args: ({ props }) => ({ slug: props.slug }), query: GetCompany },
  },
}).make({
  head: ({ queries: { detail } }) => {
    const company = AsyncResult.isSuccess(detail)
      ? detail.value?.company
      : undefined;
    return company
      ? [Head.title(company.name), ...sharedCompany(company)]
      : [Head.title("Company")];
  },
  init: () => ({ more: false, opened: [] }),
  update: {
    ClickedMore: ($) => $.evolve({ more: !$.model.more }),
    OpenedPostings: ($, { key }) =>
      $.evolve({ opened: [...$.model.opened, key] }).run(
        focus(JobTitle.at(key))
      ),
    ClickedSave: ($, { requisition }) =>
      $.emit(PageEvent.ToggledSaved({ requisition })),
    ClickedUnhide: ($, { key, requisition }) =>
      $.emit(PageEvent.ToggledHidden({ requisition })).run(
        focus(JobTitle.at(key))
      ),
  },
  view: (h, { more, opened }) => {
    const { known } = h.props;
    const name = (company: CompanyRef) =>
      h.h1(Logo(h, company, 64, true), company.name);
    return h.main(
      AsyncResult.match(h.queries.detail, {
        onFailure: () => Heading(h, "This company did not load"),
        onInitial: () =>
          h.section
            .class("band")
            .attr("aria-busy", "true")
            .children(known && name(known)),
        onSuccess: ({ value }) => {
          if (value === null) {
            return Missing(h, {
              props: {
                href: AppRoute.Companies.href(),
                instead: "All companies",
                title: "No such company",
              },
            });
          }
          const { company, describedBy, investors, jobs } = value;
          const long = company.description.length > BRIEF;
          const describer =
            investors.find(({ slug }) => slug === describedBy)?.name ??
            describedBy;
          const allJobs = AppRoute.Jobs.href({
            search: { company: company.slug },
          });
          return [
            h.section
              .class("band")
              .children(
                name(company),
                h.p
                  .class("lede", long && !more && "clamped")
                  .children(company.description),
                describedBy &&
                  h.p
                    .class("credit")
                    .children(
                      long &&
                        TextButton(
                          h,
                          more ? "Show less" : "Show more",
                          CompanyMessage.ClickedMore()
                        ),
                      h.span.children("via ", describer)
                    ),
                h.p
                  .class("facts")
                  .children(
                    titled(company.status),
                    ExternalLink(
                      h,
                      `https://${company.domain}`,
                      company.domain
                    ),
                    InvestorMarks(h, investors, companiesBackedBy)
                  )
              ),
            h.div.class("body").children(
              JobRows(h, {
                hour: h.props.hour,
                live: h.props.live,
                mode: "company",
                onHide: CompanyMessage.ClickedUnhide,
                onOpen: (key) => CompanyMessage.OpenedPostings({ key }),
                onSave: CompanyMessage.ClickedSave,
                opened,
                rows: jobs.rows,
                prefs: h.props.prefs,
              }),
              jobs.total > jobs.rows.length &&
                h.p
                  .class("note")
                  .children(
                    h.a
                      .attr("href", allJobs)
                      .children(`All ${counted(company.jobs, "role")}`)
                  )
            ),
          ];
        },
      })
    );
  },
});

export const CompanyPage = CompanyPageNoDeps.pipe(
  Component.provide(GetCompany.layer)
);
