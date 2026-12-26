import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchStaying, fetchText, maybe, missing } from "../http.ts";
import { incremental, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { JobPosting, jobPostingIn, stated } from "./structured.ts";

const INACTIVE = /<title>\s*JazzHR - Inactive Career Page/u;
const NOT_COMPANIES = new Set(["app", "www"]);

const Posted = Schema.Struct({
  ...JobPosting.fields,
  jobLocationType: maybe(Schema.String),
});

const jobsOn = Effect.fnUntraced(function* jobsOn(board: string) {
  const url = `https://${board}.applytojob.com/apply`;
  const html = yield* fetchStaying(url, url);
  if (INACTIVE.test(html)) {
    return yield* missing(url, "The career page is switched off");
  }
  const $ = load(html);
  return $(".jobs-list .list-group-item")
    .toArray()
    .map((item) => {
      const link = $(item).find("a").first();
      const beside = (icon: string) =>
        oneLine($(item).find(icon).parent().text());
      const page = link.attr("href") ?? url;
      return {
        department: beside(".fa-sitemap"),
        id: page.replace(`${url}/`, "").split("/")[0] ?? page,
        locations: [unaddressed(beside(".fa-map-marker"))],
        title: oneLine(link.text()),
        url: page,
      };
    });
});

export const jazzhr: AtsConnector = {
  ats: "jazzhr",
  find: (html) =>
    matches(html, /(?<![\w.-])([a-z0-9][\w-]*)\.applytojob\.com\b/giu).filter(
      (company) => !NOT_COMPANIES.has(company)
    ),
  postings: incremental(
    "jazzhr",
    jobsOn,
    Effect.fnUntraced(function* detail(_board, job) {
      const html = yield* fetchText(job.url);
      const posted = yield* jobPostingIn(job.url, html, Posted).pipe(
        Effect.orElseSucceed((): typeof Posted.Type => ({
          "@type": "JobPosting",
        }))
      );
      return {
        ...job,
        ...stated(posted),
        description: load(html)("#job-description").html() ?? "",
        workplace: posted.jobLocationType === "TELECOMMUTE" ? "remote" : null,
      };
    })
  ),
};
