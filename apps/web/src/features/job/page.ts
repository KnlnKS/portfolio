import { ATS_NAMES } from "@portfolio/core/domain";
import { parseJobKey } from "@portfolio/core/ids";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html, Markdown } from "effect/ui/html";

import { GetCompany } from "../../company.ts";
import { PrefsEvent } from "../../prefs.ts";
import { AppRoute } from "../../routes.ts";
import { Logo, SaveButton } from "../../ui/controls.ts";
import { ago, count, titled } from "../../ui/format.ts";
import { InvestorMarks, JobRows } from "../../ui/lists.ts";
import { Heading } from "../../ui/page.ts";
import { GetJob } from "./query.ts";

const OTHER_JOBS = 5;

const JobMessage = UiSchema.TaggedEnum({
  ClickedSave: { key: Schema.String },
});

const JobPageNoDeps = Html.component({
  events: PrefsEvent,
  message: JobMessage,
  model: Schema.Struct({}),
  name: "JobPage",
  props: Schema.Struct({
    job: Schema.String,
    saved: Schema.Array(Schema.String),
  }),
  queries: {
    company: {
      args: ({ props }) => ({ slug: parseJobKey(props.job).companySlug }),
      query: GetCompany,
    },
    detail: { args: ({ props }) => ({ key: props.job }), query: GetJob },
  },
}).make({
  head: ({ queries }) => {
    const job = AsyncResult.isSuccess(queries.detail)
      ? queries.detail.value
      : null;
    return [Head.title(job ? `${job.title} at ${job.company.name}` : "Job")];
  },
  init: () => ({}),
  update: {
    ClickedSave: ($, { key }) => $.emit(PrefsEvent.ToggledSaved({ key })),
  },
  view: (h) => {
    const { job: key, saved } = h.props;
    const company = AsyncResult.isSuccess(h.queries.company)
      ? h.queries.company.value
      : null;
    const others =
      company?.jobs.rows
        .filter((row) => row.key !== key)
        .slice(0, OTHER_JOBS) ?? [];
    return h.main(
      AsyncResult.match(h.queries.detail, {
        onFailure: () => Heading(h, "This job did not load"),
        onInitial: () => h.section.class("band").attr("aria-busy", "true"),
        onSuccess: ({ value: job }) =>
          job === null
            ? Heading(
                h,
                "This job is no longer listed",
                h.a.attr("href", AppRoute.Jobs.href()).children("All jobs")
              )
            : [
                h.section.class("band").children(
                  h.p.class("employer").children(
                    h.a
                      .attr(
                        "href",
                        AppRoute.Company.href({
                          params: { slug: job.company.slug },
                        })
                      )
                      .children(
                        Logo(h, job.company.domain, 32),
                        job.company.name
                      )
                  ),
                  h.h1(job.title),
                  h.p
                    .class("facts")
                    .children(
                      [
                        job.location,
                        job.workplace && titled(job.workplace),
                        job.employment,
                        job.department,
                        job.salary,
                        job.age === null
                          ? "Posting date unknown"
                          : `Posted ${ago(job.age).toLowerCase()}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    ),
                  h.p
                    .class("facts", "backers")
                    .children(
                      InvestorMarks(h, company?.investors ?? [], "Jobs")
                    ),
                  h.p.class("actions").children(
                    h.a
                      .class("button")
                      .attrs({
                        href: job.applyUrl,
                        rel: "noopener",
                        target: "_blank",
                      })
                      .children(`Apply on ${ATS_NAMES[job.ats]}`),
                    h.span
                      .class("tips")
                      .children(
                        SaveButton(
                          h,
                          saved.includes(key),
                          JobMessage.ClickedSave({ key })
                        )
                      )
                  )
                ),
                h.article.class("body").children(
                  Markdown.view(h, job.description).class("prose"),
                  company &&
                    others.length > 0 &&
                    h.section.class("others").children(
                      h.h2(`More at ${job.company.name}`),
                      JobRows(h, {
                        onSave: (other) =>
                          JobMessage.ClickedSave({ key: other }),
                        rows: others,
                        saved,
                      }),
                      company.jobs.total > others.length + 1 &&
                        h.p.class("note").children(
                          h.a
                            .attr(
                              "href",
                              AppRoute.Jobs.href({
                                search: { company: job.company.slug },
                              })
                            )
                            .children(
                              `All ${count(company.company.jobs)} jobs at ${job.company.name}`
                            )
                        )
                    )
                ),
              ],
      })
    );
  },
});

export const JobPage = JobPageNoDeps.pipe(
  Component.provide(Layer.mergeAll(GetJob.layer, GetCompany.layer))
);
