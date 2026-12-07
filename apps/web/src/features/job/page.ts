import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html, Markdown } from "effect/ui/html";

import { PrefsEvent } from "../../prefs.ts";
import { AppRoute } from "../../routes.ts";
import { Favicon, Star, titled } from "../../views.ts";
import { GetJob } from "./query.ts";

const JobMessage = UiSchema.TaggedEnum({ ClickedSave: {} });

const JobPageNoDeps = Html.component({
  events: PrefsEvent,
  message: JobMessage,
  model: Schema.Struct({}),
  name: "JobPage",
  props: Schema.Struct({ job: Schema.String, saved: Schema.Boolean }),
  queries: {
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
    ClickedSave: ($) => $.emit(PrefsEvent.ToggledSaved({ key: $.props.job })),
  },
  view: (h) =>
    AsyncResult.match(h.queries.detail, {
      onFailure: () => h.p.class("note").children("This job did not load."),
      onInitial: () => h.p.class("note").children("Loading…"),
      onSuccess: ({ value: job }) =>
        job === null
          ? h.section(
              h.h1("This job is no longer listed"),
              h.p(h.a.attr("href", AppRoute.Jobs.href()).children("All jobs"))
            )
          : h.article.class("job").children(
              h.header(
                h.a
                  .class("company")
                  .attr(
                    "href",
                    AppRoute.Company.href({
                      params: { slug: job.company.slug },
                    })
                  )
                  .children(Favicon(h, job.company.domain), job.company.name),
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
                      `Posted ${job.posted}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  ),
                h.p.class("actions").children(
                  h.a
                    .class("apply")
                    .attrs({
                      href: job.applyUrl,
                      rel: "noopener",
                      target: "_blank",
                    })
                    .children(`Apply on ${titled(job.ats)} ↗`),
                  Star(h, h.props.saved, JobMessage.ClickedSave())
                )
              ),
              Markdown.view(h, job.description).class("prose")
            ),
    }),
});

export const JobPage = JobPageNoDeps.pipe(Component.provide(GetJob.layer));
