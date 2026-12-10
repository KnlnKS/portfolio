import { isClosed } from "@portfolio/core/domain";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PrefsEvent } from "../../prefs.ts";
import { AppRoute } from "../../routes.ts";
import { Logo } from "../../ui/controls.ts";
import { count, counted, titled } from "../../ui/format.ts";
import { JobRows } from "../../ui/lists.ts";
import { Heading } from "../../ui/page.ts";
import { GetCompany } from "./query.ts";

const CompanyMessage = UiSchema.TaggedEnum({
  ClickedSave: { key: Schema.String },
});

const CompanyPageNoDeps = Html.component({
  events: PrefsEvent,
  message: CompanyMessage,
  model: Schema.Struct({}),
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
  init: () => ({}),
  update: {
    ClickedSave: ($, { key }) => $.emit(PrefsEvent.ToggledSaved({ key })),
  },
  view: (h) =>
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
          const { company, investors, jobs } = value;
          return [
            h.section.class("band").children(
              h.h1(Logo(h, company.domain, 64), company.name),
              h.p.class("lede").children(company.description),
              h.p.class("facts").children(
                company.status && titled(company.status),
                h.a
                  .attrs({
                    href: `https://${company.domain}`,
                    rel: "noopener",
                    target: "_blank",
                  })
                  .children(company.domain),
                investors.map(({ domain, name, slug }) =>
                  h.a
                    .key(slug)
                    .attr(
                      "href",
                      AppRoute.Companies.href({ search: { inv: slug } })
                    )
                    .children(Logo(h, domain, 24), name)
                )
              )
            ),
            h.div.class("body").children(
              h.p
                .class("note")
                .children(
                  (isClosed(company.status) &&
                    "Jobs are not indexed for companies that were acquired or shut down.") ||
                    (jobs.total === 0
                      ? "No open jobs found on a supported job board."
                      : counted(jobs.total, "open job"))
                ),
              JobRows(h, {
                onSave: (key) => CompanyMessage.ClickedSave({ key }),
                rows: jobs.rows,
                saved: h.props.saved,
              }),
              jobs.total > jobs.rows.length &&
                h.p.class("note").children(
                  h.a
                    .attr(
                      "href",
                      AppRoute.Jobs.href({
                        search: { company: company.slug },
                      })
                    )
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
