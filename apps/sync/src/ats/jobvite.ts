import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";
import { Array as Arr, Effect } from "effect";

import { fetchStaying, paged } from "../http.ts";
import {
  BOARD_SLUG,
  incremental,
  linked,
  matches,
  unaddressed,
} from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const HOST = "https://jobs.jobvite.com";
const JOBS_A_PAGE = 50;
const TOTAL = /jv-pagination-text">\s*\d+-\d+ of (\d+)/u;
const POSTED = /"datePosted":\s*"([^"]+)"/u;
const NOT_COMPANIES = new Set(["__assets__", "api", "support"]);

const boardsIn = linked(
  String.raw`jobs\.jobvite\.com/(?:careers/)?${BOARD_SLUG}`
);

const jobsOn = Effect.fnUntraced(function* jobsOn(board: string) {
  const site = `${HOST}/${board}/`;
  const link = new RegExp(String.raw`/${board}/job/(\w+)`, "giu");
  const ids = yield* paged(
    (page) => fetchStaying(`${site}search?p=${page}`, site),
    (first) => Number(TOTAL.exec(first)?.[1] ?? 0) / JOBS_A_PAGE,
    (html) => matches(html, link, ([, id = ""]) => id)
  );
  return Arr.dedupe(ids).map((id) => ({ id }));
});

export const jobvite: AtsConnector = {
  ats: "jobvite",
  find: (html) => boardsIn(html).filter((board) => !NOT_COMPANIES.has(board)),
  postings: incremental(
    "jobvite",
    jobsOn,
    Effect.fnUntraced(function* detail(board, { id }) {
      const url = `${HOST}/${board}/job/${id}`;
      const html = yield* fetchStaying(url, url);
      const $ = load(html);
      const about = $(".jv-job-detail-meta");
      about.find(".jv-inline-separator").replaceWith("|");
      const [department = "", ...places] = about.text().split("|").map(oneLine);
      return {
        department,
        description: $(".jv-job-detail-description").html() ?? "",
        id,
        locations: places.map((place) => unaddressed(place)),
        pay: [],
        postedAt: POSTED.exec(html)?.[1],
        title: oneLine($(".jv-header").first().text()),
        url,
        workplace: null,
      };
    })
  ),
};
