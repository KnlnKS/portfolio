import { classifyFunction } from "@portfolio/core/classify";
import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";

import { textOf } from "../description.ts";
import { isOpening } from "../openings.ts";
import { unaddressed } from "./connector.ts";
import type { Page, Posting } from "./connector.ts";

const ROLE =
  /\b(?:\p{L}{2,}(?:er|or|ist|yst|ant|ian|ive)|associate|chief|c[eoftm]o|head|intern|lead|nurse|president|staff|svp|vp)s?\b/iu;
const NOT_A_TITLE = [
  /^(?:\d+ |(?:as|become|find|get|hire|how|learn|meet|more|what|why)\b)|[!?]/iu,
  /\bour\b|\byour\b|\bcareers\b|\bcareer (?:map|path)|\binterview questions\b/iu,
  /\bprivacy (?:act|notice|policy|statement)\b|\bagreement$/iu,
];
const LONGEST_TITLE = 100;
const SPEAKS_OF_A_JOB = [
  /responsibilit|\b(?:the|your) (?:mission|role|tasks)\b|\bwhat you(?:['’]ll| will)\b|\byou(?:['’]ll| will) (?:be|build|lead|own|work)\b|\bday[- ]to[- ]day\b/iu,
  /requirement|qualification|\bwho you are\b|\byou have\b|\byour profile\b|\blooking for\b|\byears\b|\bmust[- ]have|\bnice to have\b|\bskills\b/iu,
  /\bapply(?:ing)?\b|\bapplication\b|\bcv\b|\bresume\b|\brésumé\b/iu,
];
const UNWRITTEN = /\bplaceholder text\b|\blorem ipsum\b/iu;
const PLACE =
  /^(?:job )?locations?\s*[:—–-]?\s*(?!,|(?:and|is|type)\b)(\S.{1,80}(?<!:))$/imu;
const PRINTED_TWICE = /^(.{4,})\1$/u;

interface Written {
  readonly heading: string;
  readonly text: string;
}

export const writtenOn = ({ html }: Page): Written => {
  const $ = load(html);
  const headings = (level: string) =>
    $(level)
      .toArray()
      .map((heading) => oneLine($(heading).text()).replace(PRINTED_TWICE, "$1"))
      .filter(Boolean);
  const title = oneLine($("title").first().text());
  const lower = headings("h2, h3");
  const heading =
    headings("h1")[0] ?? lower.find((said) => title.includes(said)) ?? lower[0];
  $("nav, header, footer").remove();
  return {
    heading: heading ?? "",
    text: textOf($.root().contents().toArray()),
  };
};

export type Told = Omit<Posting, "description" | "id" | "url">;

const isRole = (title: string) =>
  title.length <= LONGEST_TITLE &&
  ROLE.test(title) &&
  !NOT_A_TITLE.some((other) => other.test(title)) &&
  classifyFunction(title) !== null &&
  isOpening(title);

export const jobIn = ({ heading, text }: Written): Told | null =>
  isRole(heading) &&
  SPEAKS_OF_A_JOB.every((said) => said.test(text)) &&
  !UNWRITTEN.test(text)
    ? {
        department: "",
        locations: [unaddressed(PLACE.exec(text)?.[1] ?? "")],
        pay: [],
        title: heading,
        workplace: null,
      }
    : null;
