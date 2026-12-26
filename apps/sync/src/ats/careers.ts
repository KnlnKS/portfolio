import { isWithin } from "../url.ts";
import type { AtsConnector } from "./connector.ts";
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

export const careers: AtsConnector = {
  ats: "careers",
  backup: true,
  readWithin: "5 minutes",
  find: () => [],
  listedOn: (page) => jobsListedOn([page], isJob).length,
  postings: jobPages("careers", (board) => board, isJob),
};
