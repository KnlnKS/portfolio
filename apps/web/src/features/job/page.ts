import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, UiSchema } from "effect/ui";
import { Html, Markdown } from "effect/ui/html";

import { PrefsEvent } from "../../prefs.ts";
import { AppRoute } from "../../routes.ts";
import { SaveButton } from "../../ui/controls.ts";
import { titled } from "../../ui/format.ts";
import { Logo } from "../../ui/lists.ts";
import { Heading } from "../../ui/page.ts";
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
    h.main(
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
                        `Posted ${job.posted}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    ),
                  h.p.class("actions").children(
                    h.a
                      .class("button")
                      .attrs({
                        href: job.applyUrl,
                        rel: "noopener",
                        target: "_blank",
                      })
                      .children(`Apply on ${titled(job.ats)}`),
                    h.span
                      .class("tips")
                      .children(
                        SaveButton(h, h.props.saved, JobMessage.ClickedSave())
                      )
                  )
                ),
                h.article
                  .class("body")
                  .children(Markdown.view(h, job.description).class("prose")),
              ],
      })
    ),
});

export const JobPage = JobPageNoDeps.pipe(Component.provide(GetJob.layer));
