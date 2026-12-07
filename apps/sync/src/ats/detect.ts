import { slugify } from "@portfolio/core/ids";
import { Context, Effect, Layer, Semaphore } from "effect";

import { fetchPage, isMissing } from "../http.ts";
import { domainOf, squash } from "../url.ts";
import type { BoardOwner, BoardRef } from "./connector.ts";
import { connectors } from "./registry.ts";

interface Prospect {
  readonly domain: string;
  readonly hints: readonly string[];
  readonly name: string;
}

const NOT_BOARDS = new Set(["api", "embed", "jobs", "v0", "v1"]);
const CAREERS =
  /career|jobs?\b|join[-_ ]?(?:us|the|our)|work[-_ ]?(?:with|at|for)[-_ ]?us|hiring|open[-_ ]?(?:roles|positions)|positions|vacanc/iu;
const ANCHOR = /<a\b[^>]*?href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/giu;
const HOPS = [3, 2, 0];

const ESCAPES: Readonly<Record<string, string>> = {
  "%2f": "/",
  "%3a": ":",
  "%3d": "=",
  "%3f": "?",
  "&amp;": "&",
  "\\/": "/",
  "\\u002f": "/",
};

const unescape = (text: string) =>
  text.replaceAll(
    /\\\/|\\u002f|%2f|%3a|%3d|%3f|&amp;/giu,
    (escape) => ESCAPES[escape.toLowerCase()] ?? escape
  );

const label = ({ domain }: Pick<Prospect, "domain">) =>
  domain.split(".")[0] ?? "";

export const namedAfter = (
  { board }: BoardRef,
  company: Pick<Prospect, "domain" | "name">
) =>
  [squash(company.name), squash(label(company))].some(
    (name) => name && squash(board.replaceAll("%20", "")).includes(name)
  );

export const findBoards = (text: string, prospect?: Prospect): BoardRef[] => {
  const page = unescape(text);
  const boards = Object.values(connectors).flatMap(({ ats, find }) =>
    find(page)
      .filter((board) => !NOT_BOARDS.has(board))
      .map((board) => ({ ats, board }))
  );
  if (!prospect) {
    return boards;
  }
  const own = (ref: BoardRef) => Number(namedAfter(ref, prospect));
  return boards.toSorted((a, b) => own(b) - own(a));
};

const careerLinks = (html: string, base: string) => {
  const anchors = Array.from(
    html.matchAll(ANCHOR),
    ([, href = "", text = ""]) => ({
      byPath: CAREERS.test(href),
      byText: CAREERS.test(text),
      href,
    })
  )
    .filter(({ byPath, byText }) => byPath || byText)
    .toSorted((a, b) => Number(b.byPath) - Number(a.byPath));

  return [...anchors.map(({ href }) => href), "/careers", "/jobs"].flatMap(
    (href) => {
      const url = URL.parse(href, base);
      return url?.protocol.startsWith("http") ? [url.href] : [];
    }
  );
};

const page = (url: string) =>
  fetchPage(url).pipe(
    Effect.timeout("20 seconds"),
    Effect.orElseSucceed(() => null)
  );

const scan = Effect.fn("detect.scan")(function* scan(prospect: Prospect) {
  const seen = new Set<string>();
  let urls = [`https://${prospect.domain}`];

  for (const follow of HOPS) {
    const pages = (yield* Effect.forEach(urls, page, {
      concurrency: "unbounded",
    })).filter((loaded) => loaded !== null);
    const boards = findBoards(
      pages.map(({ html, url }) => `${url}\n${html}`).join("\n"),
      prospect
    );
    if (boards.length > 0) {
      return boards;
    }
    urls = pages
      .flatMap(({ html, url }) => careerLinks(html, url))
      .filter((url) => !seen.has(url) && seen.add(url))
      .slice(0, follow);
  }
  return [];
});

const owns = (prospect: Prospect, owner: BoardOwner | undefined) => {
  if (!owner) {
    return false;
  }
  const host = owner.website ? domainOf(owner.website) : undefined;
  return host
    ? host === prospect.domain || host.endsWith(`.${prospect.domain}`)
    : squash(owner.name) === squash(prospect.name);
};

export class Guessing extends Context.Service<Guessing, Semaphore.Semaphore>()(
  "sync/Guessing"
) {
  static readonly layer = Layer.effect(Guessing, Semaphore.make(8));
}

const guess = Effect.fn("detect.guess")(function* guess(prospect: Prospect) {
  const guessing = yield* Guessing;
  const slugs = new Set(
    [
      label(prospect),
      label(prospect).replaceAll("-", ""),
      squash(prospect.name),
      slugify(prospect.name),
      prospect.domain,
    ].filter(Boolean)
  );
  const guesses = Object.values(connectors).flatMap(({ ats, owner }) =>
    owner ? [...slugs].map((board) => ({ ats, board, owner })) : []
  );
  const confirmed = yield* Effect.filter(
    guesses,
    ({ board, owner }) =>
      guessing
        .withPermits(1)(owner(board))
        .pipe(
          Effect.map((found) => owns(prospect, found)),
          Effect.catchIf(isMissing, () => Effect.succeed(false))
        ),
    { concurrency: 4 }
  );
  return confirmed.map(({ ats, board }) => ({ ats, board }));
});

export const detect = Effect.fn("detect")(function* detect(prospect: Prospect) {
  const hinted = findBoards(prospect.hints.join("\n"), prospect);
  const seen = hinted.length > 0 ? hinted : yield* scan(prospect);
  return seen.length > 0
    ? { boards: seen, guessed: false }
    : { boards: yield* guess(prospect), guessed: true };
});
