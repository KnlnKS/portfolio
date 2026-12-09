import { slugify } from "@portfolio/core/ids";
import { Effect } from "effect";

import { fetchPage, isMissing } from "../http.ts";
import { companyDomain, isWithin, squash } from "../url.ts";
import type { BoardRef } from "./connector.ts";
import { connectors } from "./registry.ts";

interface Prospect {
  readonly domain: string;
  readonly name: string;
}

interface Page {
  readonly asked: string;
  readonly html: string;
  readonly url: string;
}

const NOT_BOARDS = new Set(["api", "embed", "jobs", "v0", "v1"]);
const CAREERS =
  /career|jobs?\b|join[-_ ]?(?:us|the|our)|work[-_ ]?(?:with|at|for)[-_ ]?us|hiring|open[-_ ]?(?:roles|positions)|positions|vacanc/iu;
const ANCHOR = /<a\b[^>]*?href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/giu;
const HOPS = [3, 2];
const UNNAMED_AT_MOST = 3;

const ESCAPES: Readonly<Record<string, string>> = {
  "%2f": "/",
  "%3a": ":",
  "%3d": "=",
  "%3f": "?",
  "&amp;": "&",
  "\\/": "/",
  "\\u002f": "/",
};

const ESCAPED = new RegExp(
  Object.keys(ESCAPES)
    .map((escape) =>
      escape.replaceAll(/[$()*+./?[\\\]^{|}]/gu, String.raw`\$&`)
    )
    .join("|"),
  "giu"
);

const unescape = (text: string) =>
  text.replaceAll(ESCAPED, (escape) => ESCAPES[escape.toLowerCase()] ?? escape);

const label = ({ domain }: Pick<Prospect, "domain">) =>
  domain.split(".")[0] ?? "";

export const namedAfter = (
  { board }: BoardRef,
  company: Pick<Prospect, "domain" | "name">
) =>
  [squash(company.name), squash(label(company))].some(
    (name) => name && squash(board.replaceAll("%20", "")).includes(name)
  );

export const findBoards = (text: string): BoardRef[] => {
  const page = unescape(text);
  return Object.values(connectors).flatMap(({ ats, find }) =>
    find(page)
      .filter((board) => !NOT_BOARDS.has(board))
      .map((board) => ({ ats, board }))
  );
};

const candidates = (prospect: Prospect, own: string, all = own) => {
  const named = (ref: BoardRef) => namedAfter(ref, prospect);
  const unnamed = findBoards(own).filter((ref) => !named(ref));
  return [
    ...findBoards(all).filter(named),
    ...(unnamed.length > UNNAMED_AT_MOST ? [] : unnamed),
  ];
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

const load = (urls: readonly string[]) =>
  Effect.forEach(
    urls,
    (asked) =>
      fetchPage(asked).pipe(
        Effect.map((page): Page => ({ ...page, asked })),
        Effect.timeout("20 seconds"),
        Effect.orElseSucceed(() => null)
      ),
    { concurrency: "unbounded" }
  ).pipe(Effect.map((pages) => pages.filter((page) => page !== null)));

const text = (pages: readonly Page[]) =>
  pages.map(({ html, url }) => `${url}\n${html}`).join("\n");

const scan = Effect.fn("detect.scan")(function* scan(prospect: Prospect) {
  let pages = yield* load([`https://${prospect.domain}`]);
  const sites = [
    prospect.domain,
    ...pages.flatMap(({ url }) => companyDomain(url) ?? []),
  ];
  const own = ({ asked, url }: Page) =>
    sites.some((site) => isWithin(asked, site) || isWithin(url, site));
  const boards = () =>
    candidates(prospect, text(pages.filter(own)), text(pages));
  const seen = new Set<string>();

  for (const follow of HOPS) {
    const found = boards();
    if (found.length > 0) {
      return { found, sites };
    }
    pages = yield* load(
      pages
        .flatMap(({ html, url }) => careerLinks(html, url))
        .filter((url) => !seen.has(url) && seen.add(url))
        .slice(0, follow)
    );
  }
  return { found: boards(), sites };
});

export const names = (said: string, site: string) =>
  new RegExp(
    String.raw`(?<![\w-])${site.replaceAll(".", String.raw`\.`)}(?![\w-]|\.\w)`,
    "iu"
  ).test(said);

const guess = Effect.fn("detect.guess")(function* guess(
  prospect: Prospect,
  sites: readonly string[]
) {
  const slugs = new Set(
    [
      label(prospect),
      label(prospect).replaceAll("-", ""),
      squash(prospect.name),
      slugify(prospect.name),
      prospect.domain,
    ].filter(Boolean)
  );
  const guesses = Object.values(connectors).flatMap(({ ats, vouching }) =>
    vouching ? [...slugs].map((board) => ({ ats, board, vouching })) : []
  );
  const confirmed = yield* Effect.filter(
    guesses,
    ({ board, vouching }) =>
      vouching(board).pipe(
        Effect.map((said) => sites.some((site) => names(said, site))),
        Effect.catchIf(isMissing, () => Effect.succeed(false))
      ),
    { concurrency: 4 }
  );
  return confirmed.map(({ ats, board }) => ({ ats, board }));
});

export const hinted = (prospect: Prospect, hints: readonly string[]) =>
  candidates(prospect, hints.join("\n"));

export const detect = Effect.fn("detect")(function* detect(prospect: Prospect) {
  const { found, sites } = yield* scan(prospect);
  return found.length > 0
    ? { boards: found, guessed: false }
    : { boards: yield* guess(prospect, sites), guessed: true };
});
