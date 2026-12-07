import { isClosed } from "@portfolio/core/domain";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PrefsEvent } from "../../prefs.ts";
import { AppRoute } from "../../routes.ts";
import { Favicon, JobList, count, titled } from "../../views.ts";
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
    AsyncResult.match(h.queries.detail, {
      onFailure: () => h.p.class("note").children("This company did not load."),
      onInitial: () => h.p.class("note").children("Loading…"),
      onSuccess: ({ value }) => {
        if (value === null) {
          return h.section(
            h.h1("No such company"),
            h.p(
              h.a
                .attr("href", AppRoute.Companies.href())
                .children("All companies")
            )
          );
        }
        const { company, investors, jobs } = value;
        return h.section(
          h.header(
            h.h1(Favicon(h, company.domain), company.name),
            h.p.class("lede").children(company.description),
            h.p.class("facts").children(
              company.status &&
                h.span.class("status").children(titled(company.status)),
              h.a
                .attrs({
                  href: `https://${company.domain}`,
                  rel: "noopener",
                  target: "_blank",
                })
                .children(`${company.domain} ↗`),
              investors.map(({ name, slug }) =>
                h.a
                  .key(slug)
                  .attr(
                    "href",
                    AppRoute.Companies.href({ search: { inv: slug } })
                  )
                  .children(name)
              )
            )
          ),
          h.p
            .class("note")
            .children(
              (isClosed(company.status) &&
                "Jobs are only indexed for companies still operating on their own.") ||
                (jobs.total === 0
                  ? "No open jobs found on a supported job board."
                  : `${count(jobs.total)} open jobs`)
            ),
          JobList(h, {
            onSave: (key) => CompanyMessage.ClickedSave({ key }),
            rows: jobs.rows,
            saved: h.props.saved,
          }),
          jobs.total > jobs.rows.length &&
            h.p(
              h.a
                .attr(
                  "href",
                  AppRoute.Jobs.href({ search: { company: company.slug } })
                )
                .children(`All ${count(jobs.total)} jobs →`)
            )
        );
      },
    }),
});

export const CompanyPage = CompanyPageNoDeps.pipe(
  Component.provide(GetCompany.layer)
);
