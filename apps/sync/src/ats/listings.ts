import { oneLine } from "@portfolio/core/text";
import { classifyWorkplace } from "@portfolio/core/workplace";
import { load } from "cheerio";
import { Effect } from "effect";

import { textOf } from "../description.ts";
import { broken, fetchPage } from "../http.ts";
import { isOpening } from "../openings.ts";
import { unaddressed } from "./connector.ts";
import type { AtsConnector, Page, Posting } from "./connector.ts";
import { pagesOf } from "./pages.ts";
import { statedPay } from "./stated-pay.ts";

interface Layout {
  readonly row: string;
  readonly title: string;
  readonly place?: string;
  readonly mode?: string;
  readonly link?: string;
  readonly pay?: string;
}

const SMARTHELIO_FORM = "smarthelio-25040394.hs-sites-eu1.com";
const EDERA_JOB = 'a[href^="https://jobs.lever.co/edera/"]';

const layouts: Readonly<Record<string, Layout>> = {
  "cognichip.ai": {
    row: "article.oc-job",
    title: ".oc-job-title",
    place: ".oc-job-loc",
    mode: ".oc-chip:last",
  },
  "app.universal.xyz": {
    row: "div.overflow-hidden:has(h3)",
    title: "h3",
    place: ".inline-flex:eq(1)",
  },
  "mvmnt.io": {
    row: "div.mt-5:has(h2)",
    title: "h2",
    place: "p",
  },
  "straiker.ai": {
    row: "a.resources_item:has(.career_card-section)",
    title: "h3",
    place: ".career_card-section-title + div",
  },
  "mixerbox.com": {
    row: "ul.titles li",
    title: "a",
    link: "a",
  },
  "beryl8.com": {
    row: '.card:has(a[href*="/careers/positions/"])',
    title: "h5.card__title",
    link: "a",
  },
  "trymaximal.com": {
    row: "button.role",
    title: ".role-title",
    place: ".role-meta",
  },
  "smarthelio.com": {
    row: ".wpb_row.row-inner:has(h2):has(h4)",
    title: "h2",
    place: "h4",
    link: `a[href*="//${SMARTHELIO_FORM}/"]`,
  },
  "supersolid.com": {
    row: '.careers--grid div:has(> h4):has(a[href*="/careers/"])',
    title: "h4",
    place: "p.sub",
    link: 'a[href*="/careers/"]',
  },
  "axionclick.com": {
    row: "li.role",
    title: ".role-title",
    place: ".role-loc",
  },
  "macro.com": {
    row: 'div:has(> a[href^="mailto:jobs"]):has(> h2)',
    title: "h2",
    place: "h2 + div + div",
  },
  "tbx.co.in": {
    row: "div.bg-white:has(> div.flex > div > h2)",
    title: "h2",
    place: "span",
  },
  "agorareal.com": {
    row: 'a[href*="/co/"]:has(.department)',
    title: ".department",
    place: "h6",
    link: ":scope",
  },
  "mara.inc": {
    row: ".mx-role",
    title: "h3",
    place: "div:eq(1) > div:first",
  },
  "convoke.bio": {
    row: '[data-framer-name="header-container"]:has(h4)',
    title: "h4",
    place: "p",
  },
  "atomic.supply": {
    row: 'a[href*="linkedin.com/jobs/view"]',
    title: "h3",
    place: "span",
  },
  "neubird.ai": {
    row: "button:has(span.font-serif)",
    title: ".font-serif",
    place: "span.text-sm",
    mode: ".shrink-0",
  },
  "legalos.ai": {
    row: ".career-card",
    title: "h3",
    place: "div.text-size-xsmall",
  },
  "feldera.com": {
    row: "li:has(> button.group > span.text-lg)",
    title: "span.text-lg",
    place: "span.font-mono",
  },
  "provision.com": {
    row: 'a[href^="/careers/"]:has(p + p)',
    title: "p",
    place: "p:eq(1)",
    link: ":scope",
  },
  "edera.dev": {
    row: `.careers-list_item:has(${EDERA_JOB})`,
    link: EDERA_JOB,
    title: ".text-weight-medium p",
  },
  "enveloprisk.com": {
    row: ".roles__role",
    title: ".roles__title",
    place: ".roles__location",
  },
  "tryrobby.com": {
    row: "li.job",
    title: "h3",
    place: "dd",
    pay: "dd:eq(1)",
  },
  "cellchorus.com": {
    row: '.sqs-html-content ul:has(li p:contains("engineer")) li',
    title: "p",
  },
  "andrenam.com": {
    row: "a.link_open-role-cms",
    title: "h3",
    place: ".style-tagline-role",
  },
  "careers.rapid7.com": {
    row: "tr[data-job-url]",
    title: "a",
    place: ".job-search-results-location",
    mode: ".job-search-results-workplace-types",
    link: "a",
  },
  "datafruit.ai": {
    row: 'div:has(> a[href^="mailto:hiring"]):has(> div > h2)',
    title: "h2",
    place: "p",
    pay: "p.mt-4",
  },
  "dipole.com": {
    row: 'a[href*="/careers/"]:has(span)',
    title: "span",
    place: "span:eq(1)",
    mode: "span:eq(2)",
    link: ":scope",
  },
  "floodmapp.com": {
    row: 'div:has(> div > a:contains("Learn more")):has(> div > p)',
    title: "p",
    link: "a",
  },
  "generalaviation.com": {
    row: ".copen__card:has(.copen__apply)",
    title: ".copen__name",
  },
  "getreliancehealth.com": {
    row: 'div:has(> h4):has(> div > a[href*="/jobs/Careers/"])',
    title: "h4",
    place: "span:eq(1)",
    mode: "span:last",
    link: 'a[href*="/jobs/Careers/"]',
  },
  "gtisoft.com": {
    row: "article.careers-jobs__row",
    title: ".careers-jobs__row-title",
    place: ".careers-jobs__row-location",
    link: "a",
  },
  "hrmos.co": { row: ".pg-list-cassette", title: "h2", link: "a" },
  "menten.ai": {
    row: ".careers-item",
    title: "h6",
    place: 'p:contains("Location:")',
  },
  "netris.io": {
    row: ".job-card",
    title: ".job-card__title",
    place: ".job-card__location",
    link: ".job-card__btn",
  },
  "outlit.ai": { row: 'article:has(a[href^="mailto:"])', title: "h3" },
  "procindex.com": {
    row: ".role-card:has(.role-apply-btn)",
    title: "h3",
    place: ".role-tag:eq(1)",
    mode: ".role-tag:last",
  },
  "responsiv.ai": {
    row: 'a[href^="https://jobs.gem.com/"]',
    title: ".font-medium",
    place: ".text-lg",
  },
  "rivermarkets.com": {
    row: ".job-card",
    title: "h2",
    place: ".paper-tag:eq(1)",
  },
  "runconverge.com": {
    row: ".role:has(.role-actions)",
    title: "h3",
    place: ".role-meta span",
    link: 'a[href^="/careers/"]',
  },
  "wardstone.space": {
    row: '[data-framer-name="Master"]:has(h4):has(a[href*="jobs.gem.com"])',
    title: "h4",
    place: "p:eq(3)",
    pay: "p:eq(2)",
  },
  "ycombinator.com": {
    row: ".ycdc-card:has(h1)",
    title: "h1",
    place: "span:eq(2)",
    pay: "span",
  },
};

const openings = ({ html, url }: Page, layout: Layout): Posting[] => {
  const $ = load(html);
  const { origin } = new URL(url);
  return $(layout.row)
    .toArray()
    .flatMap((node) => {
      const row = $(node);
      const field = (selector?: string) =>
        selector ? oneLine(row.find(selector).first().text()) : "";
      const title = field(layout.title);
      if (!isOpening(title)) {
        return [];
      }
      const location = field(layout.place)
        .replace(/^([A-Z]{2})-(.+)$/u, "$2, $1")
        .replace(/^(?:Location: |Full-time · )/iu, "");
      const place =
        /^(?:Hybrid|On[- ]?site|Remote) [·/] (.+?)(?: Office)?(?: · .*)?$/iu.exec(
          location
        )?.[1] ?? location;
      const href =
        layout.link === ":scope"
          ? row.attr("href")
          : layout.link && row.find(layout.link).attr("href");
      const link = href && URL.parse(href, url);
      if (link && link.hostname === SMARTHELIO_FORM) {
        link.protocol = "https:";
      }
      const target =
        link &&
        (link.origin === origin ||
          layout.link === EDERA_JOB ||
          link.origin === `https://${SMARTHELIO_FORM}`)
          ? link.href
          : url;
      return [
        {
          id: [target, title, place].join("\t"),
          requisition: target === url ? undefined : target,
          title,
          locations: place ? place.split(" / ").map(unaddressed) : [],
          department: "",
          description: textOf(row.contents().toArray()),
          workplace: classifyWorkplace(field(layout.mode) || location),
          pay: layout.pay ? statedPay(field(layout.pay).toUpperCase()) : [],
          url: target,
        },
      ];
    });
};

const withWorkplace = (job: Posting) =>
  fetchPage(job.url).pipe(
    Effect.match({
      onFailure: () => job,
      onSuccess: ({ html }) => {
        const $ = load(html);
        const categories = $(".posting-categories");
        if (categories.length) {
          return {
            ...job,
            locations: [
              unaddressed(oneLine(categories.find(".location").text())),
            ],
            workplace: classifyWorkplace(
              categories.find(".workplaceTypes").text()
            ),
            description: html,
          };
        }
        const facts = $("h2,p").toArray();
        const start = facts.findIndex((node) => node.name === "h2") + 1;
        const [location, mode] = facts
          .slice(start, start + 2)
          .map((p) => oneLine($(p).text()));
        return start && location && mode && /(?:full|part)[- ]time/iu.test(mode)
          ? {
              ...job,
              locations: [unaddressed(location)],
              workplace: classifyWorkplace(mode),
              description: html,
            }
          : job;
      },
    })
  );

export const listings = {
  ats: "listings",
  find: () => [],
  postings: Effect.fnUntraced(function* postings(board: string) {
    const host = URL.parse(board)?.hostname.replace(/^www\./u, "");
    const layout = host && layouts[host];
    if (!layout) {
      return yield* broken(board, "No listing layout for this site");
    }
    const jobs = (yield* pagesOf(board)).flatMap((page) =>
      openings(page, layout)
    );
    const unique = [...new Map(jobs.map((job) => [job.id, job])).values()];
    return host === "floodmapp.com" || host === "edera.dev"
      ? yield* Effect.forEach(unique, withWorkplace, { concurrency: 2 })
      : unique;
  }),
} satisfies AtsConnector;
