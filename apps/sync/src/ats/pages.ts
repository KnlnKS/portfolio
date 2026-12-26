import { oneLine } from "@portfolio/core/text";
import { Effect } from "effect";
import { decodeHTML } from "entities";

import { fetchPage, isRefusal, missing } from "../http.ts";
import { incremental } from "./connector.ts";
import type { Ats, Page, Posting } from "./connector.ts";
import { asHtml, jobPostingsIn, stated } from "./structured.ts";
import { jobIn, writtenOn } from "./written.ts";
import type { Told } from "./written.ts";

const HREF = /<a\b[^>]*?\bhref=["']?([^"'\s>]+)/giu;
const SHORTEST_DESCRIPTION = 500;

const linksOn = ({ html, url: base }: Page) =>
  Array.from(html.matchAll(HREF), ([, href = ""]) =>
    URL.parse(decodeHTML(href), base)
  ).filter((link) => link !== null);

const withoutFragment = ({ href }: URL) => href.replace(/#.*$/u, "");

const statedOn = ({ html, url }: Page): readonly Posting[] =>
  jobPostingsIn(html).flatMap((posted) => {
    const title = oneLine(decodeHTML(posted.title ?? ""));
    return title
      ? [
          {
            ...stated(posted),
            department: "",
            id: title,
            title,
            url: URL.parse(posted.url ?? "")?.href ?? url,
          },
        ]
      : [];
  });

type Links = (link: URL, listing: URL) => boolean;

export const jobsListedOn = (page: Page, isJob: Links) => {
  const listing = new URL(page.url);
  const linked = new Set(
    linksOn(page)
      .filter((link) => isJob(link, listing))
      .map(withoutFragment)
  );
  return [
    ...[...linked].map((id) => ({ id })),
    ...statedOn(page).filter(({ url }) => !linked.has(url)),
  ];
};

const NO_JOB: Told = {
  department: "",
  locations: [],
  pay: [],
  title: "",
  workplace: null,
};

export const jobPages = (
  ats: Ats,
  listing: (board: string) => string,
  isJob: Links
) => {
  const read = incremental(
    ats,
    (board) =>
      Effect.map(fetchPage(listing(board)), (page) =>
        jobsListedOn(page, isJob)
      ),
    Effect.fnUntraced(function* detail(_board, job) {
      if ("title" in job) {
        return job;
      }
      const page = yield* fetchPage(job.id).pipe(
        Effect.catchIf(isRefusal, () =>
          Effect.fail(missing(job.id, "Nothing here: the page is refused"))
        )
      );
      const [posting] = statedOn(page);
      const address = { id: job.id, url: job.id };
      if (posting && posting.description.length >= SHORTEST_DESCRIPTION) {
        return { ...posting, ...address };
      }
      const written = writtenOn(page);
      const told = posting ?? jobIn(written);
      return told
        ? { ...told, ...address, description: asHtml(written.text) }
        : { ...NO_JOB, ...address, description: "" };
    })
  );
  return (board: string) =>
    Effect.map(read(board), (pages) => pages.filter(({ title }) => title));
};
