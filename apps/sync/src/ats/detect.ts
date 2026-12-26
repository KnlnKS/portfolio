import { slugify } from "@portfolio/core/ids";
import { Effect } from "effect";
import { constTrue } from "effect/Function";

import { fetchPage, isMissing } from "../http.ts";
import { companyDomain, isWithin, squash } from "../url.ts";
import type { ListedStatus } from "../vc/connector.ts";
import type { BoardRef, Page } from "./connector.ts";
import { connectors, isBackup } from "./registry.ts";

interface Prospect {
  readonly domain: string;
  readonly name: string;
  readonly status?: ListedStatus | null;
}

interface Loaded extends Page {
  readonly own: boolean;
}

type Read = readonly (readonly Loaded[])[];

const NOT_BOARDS = new Set([
  "__assets__",
  "_next",
  "api",
  "app",
  "assets",
  "attachments",
  "careers",
  "careers-analytics",
  "cdn",
  "developers",
  "embed",
  "files",
  "help",
  "job-boards",
  "jobs",
  "oneclick-ui",
  "sr-jobs",
  "support",
  "ui",
  "v0",
  "v1",
  "www",
]);
const CAREERS =
  /career|jobs?\b|join[-_ ]?(?:us|the|our)|work[-_ ]?(?:with|at|for)[-_ ]?us|hiring|open[-_ ]?(?:roles|positions)|positions|vacanc/iu;
const ANCHOR =
  /<a\b[^>]*?href=["']([^"'#]+)(?:#[^"']*)?["'][^>]*>([\s\S]*?)<\/a>/giu;
const HOPS = [3, 2];
const UNNAMED_AT_MOST = 3;
const LEADS_AT_MOST = 3;
const SCRIPTS_AT_MOST = 8;
const LISTINGS_AT_MOST = 3;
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
  const unnamed =
    prospect.status === "acquired"
      ? []
      : findBoards(own).filter((ref) => !named(ref));
  return [
    ...findBoards(all).filter(named),
    ...(unnamed.length > UNNAMED_AT_MOST ? [] : unnamed),
  ];
};

const careerLinks = ({ html, url: base }: Page) => {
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
      const url = URL.parse(unescape(href), base);
      return url?.protocol.startsWith("http") ? [url.href] : [];
    }
  );
};

const load = (
  urls: readonly string[],
  own: (...addresses: readonly string[]) => boolean
) =>
  Effect.forEach(
    urls,
    (asked) =>
      fetchPage(asked).pipe(
        Effect.map(({ html, url }): Loaded => ({
          html,
          own: own(asked, url),
          url,
        })),
        Effect.timeout("20 seconds"),
        Effect.orElseSucceed(() => null)
      ),
    { concurrency: "unbounded" }
  ).pipe(Effect.map((pages) => pages.filter((page) => page !== null)));

const text = (pages: readonly Page[]) =>
  pages.map(({ html, url }) => `${url}\n${html}`).join("\n");

const isOwn = ({ own }: Loaded) => own;

const boardsOn = (prospect: Prospect, pages: readonly Loaded[]) =>
  candidates(prospect, text(pages.filter(isOwn)), text(pages));

const leadsIn = ({ html }: Page) => {
  const page = unescape(html);
  return Object.values(connectors).flatMap(
    ({ leads }) => leads?.(page).slice(0, 1) ?? []
  );
};

const scriptsIn = ({ html, url }: Page) => [
  ...new Set(
    Array.from(html.matchAll(SCRIPT), ([, src = ""]) =>
      URL.parse(unescape(src), url)
    ).flatMap((script) =>
      script?.protocol.startsWith("http") ? [script.href] : []
    )
  ),
];

const listingsAmong = (pages: readonly Page[]) => {
  const landed = new Map(pages.map((page) => [page.url, page]));
  return Object.values(connectors).flatMap(({ ats, listedOn }) =>
    listedOn
      ? [...landed.values()]
          .map((page) => ({ ats, board: page.url, jobs: listedOn(page) }))
          .filter(({ jobs }) => jobs > 0)
          .toSorted((a, b) => b.jobs - a.jobs)
          .slice(0, LISTINGS_AT_MOST)
          .map(({ board }) => ({ ats, board }))
      : []
  );
};

const SPEAKS_OF_JOBS = new RegExp(
  `${CAREERS.source}|(?<![a-z])(?:${Object.keys(connectors).join("|")})(?![a-z])`,
  "iu"
);

const speaks = (script: string) =>
  Number(SPEAKS_OF_JOBS.test(URL.parse(script)?.pathname ?? ""));

const careerScripts = ([home = [], ...hops]: Read) => {
  const careers = hops.flat().filter(isOwn).map(scriptsIn);
  const uses = new Map<string, number>();
  for (const script of [...home.map(scriptsIn), ...careers].flat()) {
    uses.set(script, (uses.get(script) ?? 0) + 1);
  }
  return [...new Set(careers.flat())].toSorted(
    (a, b) => speaks(b) - speaks(a) || (uses.get(a) ?? 0) - (uses.get(b) ?? 0)
  );
};

const scan = Effect.fn("detect.scan")(function* scan(prospect: Prospect) {
  const home = yield* load([`https://${prospect.domain}`], constTrue);
  const sites = [
    prospect.domain,
    ...home.flatMap(({ url }) => companyDomain(url) ?? []),
  ];
  const ours = (...urls: readonly string[]) =>
    urls.some((url) => sites.some((site) => isWithin(url, site)));
  const seen = new Set<string>();
  const unseen = (urls: readonly string[]) =>
    urls.filter((url) => !seen.has(url) && seen.add(url));
  const hop = (follow: number) => (read: Read) =>
    load(
      unseen((read.at(-1) ?? []).flatMap(careerLinks)).slice(0, follow),
      ours
    );
  const scripts = (read: Read) =>
    load(
      unseen(careerScripts(read).filter((script) => ours(script))).slice(
        0,
        SCRIPTS_AT_MOST
      ),
      constTrue
    );

  const read: Loaded[][] = [];
  const backups: BoardRef[] = [];
  for (const stage of [() => Effect.succeed(home), ...HOPS.map(hop), scripts]) {
    const pages = yield* stage(read);
    read.push(pages);
    const leads = unseen(pages.filter(isOwn).flatMap(leadsIn));
    const found = boardsOn(prospect, [
      ...pages,
      ...(yield* load(leads.slice(0, LEADS_AT_MOST), constTrue)),
    ]);
    if (found.some((ref) => !isBackup(ref))) {
      return { backups, found, sites };
    }
    backups.push(...found);
  }
  const allButScripts = read.slice(0, -1).flat();
  const listings = listingsAmong(allButScripts.filter(({ url }) => ours(url)));
  return { backups: [...backups, ...listings], found: [], sites };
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
  const { backups, found, sites } = yield* scan(prospect);
  if (found.length > 0) {
    return { boards: found, guessed: false };
  }
  const guesses = yield* guess(prospect, sites);
  return guesses.length > 0
    ? { boards: guesses, guessed: true }
    : { boards: backups, guessed: false };
});
