import { isClosed } from "@portfolio/core/domain";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetCompany } from "../../company.ts";
import { PrefsEvent } from "../../prefs.ts";
import { AppRoute } from "../../routes.ts";
import { ExternalLink, Logo, TextButton } from "../../ui/controls.ts";
import { count, titled } from "../../ui/format.ts";
import { InvestorMarks, JobRows } from "../../ui/lists.ts";
import { Heading } from "../../ui/page.ts";

const CompanyMessage = UiSchema.TaggedEnum({
  ClickedMore: {},
  ClickedSave: { key: Schema.String },
});

const BRIEF = 160;

const CompanyPageNoDeps = Html.component({
  events: PrefsEvent,
  message: CompanyMessage,
  model: Schema.Struct({ more: Schema.Boolean }),
  name: "CompanyPage",
  props: Schema.Struct({
    saved: Schema.Array(Schema.String),
    slug: Schema.String,
  }),
  queries: {
    detail: { args: ({ props }) => ({ slug: props.slug }), query: GetCompany },
  },
}).make({
  head: ({ queries }) => [
    Head.title(
      (AsyncResult.isSuccess(queries.detail) &&
        queries.detail.value?.company.name) ||
        "Company"
    ),
  ],
  init: () => ({ more: false }),
  update: {
    ClickedMore: ($) => $.evolve({ more: !$.model.more }),
    ClickedSave: ($, { key }) => $.emit(PrefsEvent.ToggledSaved({ key })),
  },
  view: (h, { more }) =>
    h.main(
      AsyncResult.match(h.queries.detail, {
        onFailure: () => Heading(h, "This company did not load"),
        onInitial: () => h.section.class("band").attr("aria-busy", "true"),
        onSuccess: ({ value }) => {
          if (value === null) {
            return Heading(
              h,
              "No such company",
              h.a
                .attr("href", AppRoute.Companies.href())
                .children("All companies")
            );
          }
          const { company, describedBy, investors, jobs } = value;
          const long = company.description.length > BRIEF;
          const describer =
            investors.find(({ slug }) => slug === describedBy) ?? describedBy;
          const allJobs = AppRoute.Jobs.href({
            search: { company: company.slug },
          });
          return [
            h.section.class("band").children(
              h.h1(Logo(h, company.domain, 64), company.name),
              h.p
                .class("lede", long && !more && "clamped")
                .children(company.description),
              describedBy &&
                h.p.class("credit").children(
                  long &&
                    TextButton(
                      h,
                      more ? "Show less" : "Show more",
                      CompanyMessage.ClickedMore()
                    ),
                  h.span.children(
                    "via ",
                    typeof describer === "string"
                      ? describer
                      : h.a
                          .attr(
                            "href",
                            AppRoute.Companies.href({
                              search: { inv: describer.slug },
                            })
                          )
                          .children(describer.name)
                  )
                ),
              h.p
                .class("facts")
                .children(
                  company.status && titled(company.status),
                  ExternalLink(h, `https://${company.domain}`, company.domain),
                  InvestorMarks(h, investors, "Companies")
                )
            ),
            h.div.class("body").children(
              jobs.total === 0 &&
                h.p
                  .class("summary")
                  .children(
                    isClosed(company.status)
                      ? "Jobs are not indexed for companies that were acquired or shut down."
                      : "No open jobs found on a supported job board."
                  ),
              JobRows(h, {
                onSave: (key) => CompanyMessage.ClickedSave({ key }),
                rows: jobs.rows,
                saved: h.props.saved,
              }),
              jobs.total > jobs.rows.length &&
                h.p
                  .class("note")
                  .children(
                    h.a
                      .attr("href", allJobs)
                      .children(`All ${count(jobs.total)} jobs`)
                  )
            ),
          ];
        },
      })
    ),
});

export const CompanyPage = CompanyPageNoDeps.pipe(
  Component.provide(GetCompany.layer)
);
