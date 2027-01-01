import { isWithin } from "../url.ts";
import { CARE_BOARD, carePostings } from "./care.ts";
import type { AtsConnector, BoardRef, Page } from "./connector.ts";
import { jobPages, jobsListedOn } from "./pages.ts";

const UNDER_CAREERS =
  /career|(?<![a-z])(?:jobs?|vacanc(?:y|ies)|positions?|openings?|roles?|hiring|join(?:-us)?|work-(?:at|for|here|with)[\w-]*|opportunit(?:y|ies)|recruit(?:ing|ment)?|o)(?![a-z])/iu;

const isJob = (link: URL, listing: URL) => {
  const parents = link.pathname.replace(/\/$/u, "").split("/").slice(0, -1);
  return (
    isWithin(link.href, listing.hostname.replace(/^www\./u, "")) &&
    link.pathname.length > 1 &&
    link.pathname !== listing.pathname &&
    UNDER_CAREERS.test([link.hostname, ...parents].join("/"))
  );
};

const LISTINGS_AT_MOST = 3;

export const careersListings = (pages: readonly Page[]): BoardRef[] =>
  [...new Map(pages.map((page) => [page.url, page])).values()]
    .filter((page) => !isWithin(page.url, "care.com"))
    .map((page) => ({
      board: page.url,
      jobs: jobsListedOn([page], isJob).length,
    }))
    .filter(({ jobs }) => jobs > 0)
    .toSorted((a, b) => b.jobs - a.jobs)
    .slice(0, LISTINGS_AT_MOST)
    .map(({ board }) => ({ ats: "careers", board }));

const companyPages = jobPages("careers", (board) => board, isJob);

export const careers: AtsConnector = {
  ats: "careers",
  backup: true,
  readWithin: "5 minutes",
  find: () => [],
  postings: (board) =>
    board === CARE_BOARD ? carePostings(board) : companyPages(board),
};
