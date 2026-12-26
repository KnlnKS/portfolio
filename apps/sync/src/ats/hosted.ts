import { linked } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { jobPages } from "./pages.ts";

const NOT_COMPANIES =
  /^(?:api|app(?!\.trinethire)|(?:[\w-]*-)?(?:assets|attachments)|cdn|help|portal|suporte-candidatos|support|www)\./u;
const MOST_JOBS = 500;
const COMPANY = String.raw`[a-z0-9][\w-]*`;

const listings = linked(
  String.raw`//(careers\.kula\.ai/${COMPANY})`,
  String.raw`//(herp\.careers/v1/${COMPANY})`,
  String.raw`//(careers\.jobscore\.com/careers/${COMPANY})`,
  String.raw`//(${COMPANY}\.careerplug\.com/jobs)\b`,
  String.raw`//(${COMPANY}\.freshteam\.com/jobs)\b`,
  String.raw`//(app\.trinethire\.com/companies/${COMPANY}/jobs)\b`,
  String.raw`//(${COMPANY}\.gupy\.io)\b`,
  String.raw`//(${COMPANY}\.hire\.trakstar\.com)\b`
);

const isJob = (link: URL, listing: URL) =>
  link.hostname === listing.hostname &&
  link.pathname.startsWith(`${listing.pathname.replace(/\/$/u, "")}/`) &&
  link.pathname.length > 1;

const listingOf = (board: string) =>
  board.endsWith("trakstar.com")
    ? `https://${board}/?limit=${MOST_JOBS}`
    : `https://${board}`;

export const hosted: AtsConnector = {
  ats: "hosted",
  readWithin: "5 minutes",
  find: (html) => listings(html).filter((board) => !NOT_COMPANIES.test(board)),
  postings: jobPages("hosted", listingOf, isJob),
};
