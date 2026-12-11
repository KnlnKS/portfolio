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
  readonly vouched?: boolean;
}

const NOT_BOARDS = new Set(["api", "embed", "jobs", "v0", "v1"]);
const CAREERS =
  /career|jobs?\b|join[-_ ]?(?:us|the|our)|work[-_ ]?(?:with|at|for)[-_ ]?us|hiring|open[-_ ]?(?:roles|positions)|positions|vacanc/iu;
const ANCHOR = /<a\b[^>]*?href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/giu;
const HOPS = [3, 2];
const UNNAMED_AT_MOST = 3;
const LEADS_AT_MOST = 3;
const SCRIPTS_AT_MOST = 8;
const SCRIPT = /<script\b[^>]*?\bsrc=["']([^"']+)["']/giu;

const ESCAPES: Readonly<Record<string, string>> = {
  "%2f": "/",
  "%3a": ":",
  "%3d": "=",
  "%3f": "?",
  "&amp;": "&",
  '\\"': '"',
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

const vouched = (pages: readonly Page[]) =>
  pages.map((page): Page => ({ ...page, vouched: true }));

const leadsIn = ({ html }: Page) => {
  const page = unescape(html);
  return Object.values(connectors).flatMap(
    ({ leads }) => leads?.(page).slice(0, 1) ?? []
  );
};

const scriptsIn = ({ html, url }: Page) =>
  Array.from(html.matchAll(SCRIPT), ([, src = ""]) =>
    URL.parse(unescape(src), url)
  ).flatMap((script) =>
    script?.protocol.startsWith("http") ? [script.href] : []
  );

const SPEAKS_OF_JOBS = new RegExp(
  [CAREERS.source, ...Object.keys(connectors)].join("|"),
  "iu"
);

const speaks = (script: string) =>
  Number(SPEAKS_OF_JOBS.test(URL.parse(script)?.pathname ?? ""));

const ranked = (read: readonly Page[], careers: readonly Page[]) => {
  const uses = new Map<string, number>();
  for (const script of read.flatMap((page) => [...new Set(scriptsIn(page))])) {
    uses.set(script, (uses.get(script) ?? 0) + 1);
  }
  return [...new Set(careers.flatMap(scriptsIn))].toSorted(
    (a, b) => speaks(b) - speaks(a) || (uses.get(a) ?? 0) - (uses.get(b) ?? 0)
  );
};

const scan = Effect.fn("detect.scan")(function* scan(prospect: Prospect) {
  const home = yield* load([`https://${prospect.domain}`]);
  const sites = [
    prospect.domain,
    ...home.flatMap(({ url }) => companyDomain(url) ?? []),
  ];
  const own = ({ asked, url, vouched: lead }: Page) =>
    lead === true ||
    sites.some((site) => isWithin(asked, site) || isWithin(url, site));
  const seen = new Set<string>();
  const unseen = (urls: readonly string[]) =>
    urls.filter((url) => !seen.has(url) && seen.add(url));
  const followed = Effect.fn("detect.followed")(function* followed(
    found: readonly Page[]
  ) {
    const leads = unseen(found.filter(own).flatMap(leadsIn));
    return [...found, ...vouched(yield* load(leads.slice(0, LEADS_AT_MOST)))];
  });
  let pages = yield* followed(home);
  const read = [...pages];
  const boards = () =>
    candidates(prospect, text(pages.filter(own)), text(pages));

  for (const follow of HOPS) {
    const found = boards();
    if (found.length > 0) {
      return { found, sites };
    }
    pages = yield* followed(
      yield* load(
        unseen(pages.flatMap(({ html, url }) => careerLinks(html, url))).slice(
          0,
          follow
        )
      )
    );
    read.push(...pages);
  }
  const found = boards();
  if (found.length > 0) {
    return { found, sites };
  }
  const scripts = unseen(
    ranked(
      read.filter(own),
      read.filter((page) => !home.includes(page) && own(page))
    ).filter((script) => sites.some((site) => isWithin(script, site)))
  );
  pages = vouched(yield* load(scripts.slice(0, SCRIPTS_AT_MOST)));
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
