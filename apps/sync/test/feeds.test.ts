import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { adp } from "../src/ats/adp.ts";
import type { AtsConnector } from "../src/ats/connector.ts";
import { hosted } from "../src/ats/hosted.ts";
import { inhire } from "../src/ats/inhire.ts";
import { keka } from "../src/ats/keka.ts";
import { manatal } from "../src/ats/manatal.ts";
import { oracle } from "../src/ats/oracle.ts";
import { paycor } from "../src/ats/paycor.ts";
import { paylocity } from "../src/ats/paylocity.ts";
import { personio } from "../src/ats/personio.ts";
import { phenom } from "../src/ats/phenom.ts";
import { pinpoint } from "../src/ats/pinpoint.ts";
import { polymer } from "../src/ats/polymer.ts";
import { ukg } from "../src/ats/ukg.ts";
import { zoho } from "../src/ats/zoho.ts";
import { isMissing } from "../src/http.ts";
import { memory, refuse, web } from "./support.ts";
import type { Asked } from "./support.ts";

const reading = (
  { postings }: AtsConnector,
  board: string,
  answer: (asked: Asked) => object | string
) =>
  postings(board).pipe(
    Effect.provide([
      web((asked) => {
        const said = answer(asked);
        return typeof said === "string"
          ? Object.defineProperty(new Response(said), "url", {
              value: asked.url,
            })
          : Response.json(said);
      }).layer,
      memory().layer,
    ])
  );

const escaped = (json: object) => JSON.stringify(json).replaceAll('"', "&#34;");

describe("adp", () => {
  it.effect(
    "reads every page of jobs, and links each by the id its page goes by",
    Effect.fnUntraced(function* everyPage() {
      const listed = {
        customFieldGroup: {
          stringFields: [
            { nameCode: { codeValue: "ExternalJobID" }, stringValue: "599" },
          ],
        },
        itemID: "9_1",
        payGradeRange: {
          maximumRate: { amountValue: 18, currencyCode: "USD" },
          minimumRate: { amountValue: 16, currencyCode: "USD" },
        },
        requisitionLocations: [
          {
            address: {
              cityName: "Solon",
              countrySubdivisionLevel1: { codeValue: "OH" },
            },
            nameCode: { shortName: "HQ, Solon, OH, US" },
          },
          { nameCode: { shortName: "Remote US" } },
          { nameCode: { shortName: "Mumbai, IN" } },
          { nameCode: { shortName: "US" } },
          {
            address: {
              cityName: "Oakland",
              countrySubdivisionLevel1: { codeValue: "CA" },
            },
          },
        ],
        requisitionTitle: "Printer",
      };
      const jobs = yield* reading(adp, "c1/9_2", ({ url }) => {
        const from = /\?cid=c1&ccId=9_2&.*\$skip=(\d+)$/u.exec(url)?.[1];
        return from
          ? {
              jobRequisitions: [{ ...listed, itemID: `from ${from}` }],
              meta: { totalNumber: 21 },
            }
          : { ...listed, requisitionDescription: "<p>Print</p>" };
      });
      expect(jobs.map(({ id }) => id)).toStrictEqual(["from 1", "from 21"]);
      const [job] = jobs;
      expect(job).toMatchObject({
        description: "<p>Print</p>",
        locations: [
          { address: "Solon, OH", country: "US", name: "HQ, Solon, OH, US" },
          { address: "", name: "Remote US" },
          { address: "", country: "IN", name: "Mumbai, IN" },
          { address: "", country: "US", name: "" },
          { address: "Oakland, CA", name: "Oakland, CA" },
        ],
        pay: [{ currency: "USD", kind: "hourly" }],
        url: "https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=c1&ccId=9_2&lang=en_US&jobId=599",
      });
    })
  );
});

describe("oracle", () => {
  it.effect(
    "asks for a named site by its number, a page of jobs at a time",
    Effect.fnUntraced(function* sites() {
      const jobs = yield* reading(
        oracle,
        "acme.oraclecloud.com/Acme-Jobs",
        ({ url }) => {
          if (url.endsWith("/sites/Acme-Jobs")) {
            return '<link href="/logo?siteNumber=CX_7&size=16">';
          }
          const offset = /siteNumber=CX_7,limit=200,offset=(\d+)/u.exec(url);
          return offset
            ? {
                items: [
                  {
                    TotalJobsCount: 201,
                    requisitionList: [
                      {
                        Id: String(offset[1]),
                        PrimaryLocation: "Oslo, Norway",
                        Title: "Engineer",
                        WorkplaceType: "Hybrid",
                        secondaryLocations: [{ Name: "Berlin, Germany" }],
                      },
                    ],
                  },
                ],
              }
            : { items: [{ ExternalDescriptionStr: "Build" }] };
        }
      );
      expect(jobs.map(({ id }) => id)).toStrictEqual(["0", "200"]);
      expect(jobs[0]).toMatchObject({
        locations: [{ name: "Oslo, Norway" }, { name: "Berlin, Germany" }],
        url: "https://acme.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Acme-Jobs/job/0",
        workplace: "hybrid",
      });
    })
  );
});

describe("paylocity", () => {
  it.effect(
    "reads a job's text from its page, whether or not it carries structured data",
    Effect.fnUntraced(function* page() {
      const jobs = yield* reading(paylocity, "guid", ({ url }) =>
        url.endsWith("/All/guid")
          ? `window.pageData = ${JSON.stringify({
              Jobs: [
                {
                  IsRemote: false,
                  JobId: 7,
                  JobLocation: { City: "Reno", State: "NV" },
                  JobTitle: "Technician",
                  LocationName: "Plant 2",
                },
              ],
            })};`
          : '<div class="job-preview-details">Weld</div>'
      );
      expect(jobs).toMatchObject([
        {
          description: "Weld",
          id: "7",
          locations: [{ address: "Reno, NV", name: "Plant 2" }],
        },
      ]);
    })
  );
});

const position = (id: number, text: string) =>
  `<position><id>${id}</id><office>Munich</office><additionalOffices><office>Berlin</office></additionalOffices><name>Role</name><jobDescriptions>${text && `<jobDescription><name>You</name><value><![CDATA[${text}]]></value></jobDescription>`}</jobDescriptions></position>`;

describe("personio", () => {
  it.effect(
    "takes a job's text in English, or as written where nobody translated it",
    Effect.fnUntraced(function* languages() {
      const jobs = yield* reading(personio, "acme", ({ url }) =>
        url.endsWith("?language=en")
          ? `<workzag-jobs>${position(1, "Build")}${position(2, "")}</workzag-jobs>`
          : `<workzag-jobs>${position(1, "Bauen")}${position(2, "Verkaufen")}</workzag-jobs>`
      );
      expect(jobs.map(({ description }) => description)).toStrictEqual([
        "You<p>Build",
        "You<p>Verkaufen",
      ]);
      expect(jobs[0]?.locations.map(({ name }) => name)).toStrictEqual([
        "Munich",
        "Berlin",
      ]);
    })
  );
});

const paying = (id: string, visible: boolean) => ({
  compensation_currency: "GBP",
  compensation_frequency: "year",
  compensation_maximum: 60_000,
  compensation_minimum: 50_000,
  compensation_visible: visible,
  id,
  title: "Engineer",
  url: `https://acme.pinpointhq.com/postings/${id}`,
});

describe("phenom", () => {
  it.effect(
    "deduplicates mapped jobs across pages and retries only the blocked detail next run",
    Effect.fnUntraced(function* mapped() {
      const board = "https://careers.acme.com/global/en";
      const maps: Readonly<Record<string, string>> = {
        [`${board}/sitemap.xml`]: `<sitemapindex><sitemap><loc>${board}/sitemap1.xml</loc></sitemap><sitemap><loc>${board}/sitemap2.xml</loc></sitemap></sitemapindex>`,
        [`${board}/sitemap1.xml`]: `<urlset><url><loc>${board}/home</loc></url><url><loc>${board}/job/a</loc></url></urlset>`,
        [`${board}/sitemap2.xml`]: `<urlset><url><loc>${board}/job/a</loc></url><url><loc>${board}/job/b</loc></url></urlset>`,
      };
      const job = {
        title: "Engineer",
        description: "Build",
        location: "NY",
        RemoteType: "Hybrid",
        multi_location: [{ location: "NY" }, { location: "TX" }],
      };
      const detail = `phApp.ddo = ${JSON.stringify({ jobDetail: { data: { job } } })}; phApp.experimentData = {};`;
      let blocked = true;
      const site = web(({ url }) =>
        blocked && url.endsWith("/b")
          ? refuse(403)
          : new Response(maps[url] ?? detail)
      );
      const read = phenom
        .postings(board)
        .pipe(Effect.provide([site.layer, memory().layer]));
      expect(yield* read).toMatchObject([
        {
          url: `${board}/job/a`,
          workplace: "hybrid",
          locations: [{ name: "NY" }, { name: "TX" }],
        },
      ]);
      blocked = false;
      expect((yield* read).map(({ url }) => url)).toEqual([
        `${board}/job/a`,
        `${board}/job/b`,
      ]);
      expect(site.asked.filter(({ url }) => url.endsWith("/a"))).toHaveLength(
        1
      );
    })
  );
});

describe("pinpoint", () => {
  it.effect(
    "keeps the province that identifies a small town without repeating the site name",
    Effect.fnUntraced(function* location() {
      const jobs = yield* reading(pinpoint, "acme", () => ({
        data: [
          {
            ...paying("1", true),
            location: {
              city: "Mojave",
              province: "California",
              name: "Mojave",
            },
          },
        ],
      }));
      expect(jobs[0]?.locations[0]?.name).toBe("Mojave, California");
    })
  );

  it.effect(
    "shows a job's pay only when its company does",
    Effect.fnUntraced(function* pay() {
      const jobs = yield* reading(pinpoint, "acme", () => ({
        data: [paying("1", true), paying("2", false)],
      }));
      expect(jobs.map(({ pay: shown }) => shown.length)).toStrictEqual([1, 0]);
    })
  );
});

describe("zoho", () => {
  it.effect(
    "asks a job's page only for the text its list leaves out, and drops a job whose page is gone",
    Effect.fnUntraced(function* listed() {
      const job = { City: "Pune", Posting_Title: "Analyst" };
      const jobs = [
        { ...job, id: "1" },
        { ...job, Job_Description: "Sell", id: "2" },
        { ...job, id: "3" },
      ];
      const pages: Readonly<Record<string, string>> = {
        1: String.raw`var jobs = JSON.parse('[{\x22id\x22:\x221\x22,\x22Posting_Title\x22:\x22Analyst\x22,\x22Job_Description\x22:\x22<p class=\\\x22a\\\x22>Two\-way<\/p>\x22}]');`,
        Careers: `<input type="hidden" value="${escaped(jobs)}" id="jobs">`,
      };
      const read = yield* reading(
        zoho,
        "acme.zohorecruit.in/jobs/Careers",
        ({ url }) => pages[url.split("/").at(-1) ?? ""] ?? "Sorry"
      );
      expect(read.map(({ description }) => description)).toStrictEqual([
        '<p class="a">Two-way</p>',
        "Sell",
      ]);
    })
  );
});

describe("manatal", () => {
  it.effect(
    "reads every page of a company's jobs",
    Effect.fnUntraced(function* pages() {
      const jobs = yield* reading(manatal, "acme", ({ url }) => ({
        count: 3,
        results: (url.endsWith("page=1") ? ["a", "b"] : ["c"]).map((hash) => ({
          hash,
          position_name: "Engineer",
        })),
      }));
      expect(jobs.map(({ id }) => id)).toStrictEqual(["a", "b", "c"]);
    })
  );
});

describe("hosted", () => {
  it.effect(
    "asks Trakstar for more than the 25 jobs it lists unasked",
    Effect.fnUntraced(function* everyJob() {
      const jobs = yield* reading(hosted, "acme.hire.trakstar.com", ({ url }) =>
        url.includes("/jobs/")
          ? `<script type="application/ld+json">{"@type":"JobPosting","title":"${url.at(-1)}"}</script>`
          : `<a href="/jobs/a">Role</a>${url.endsWith("/?limit=500") ? '<a href="/jobs/b">Role</a>' : ""}`
      );
      expect(jobs.map(({ title }) => title)).toStrictEqual(["a", "b"]);
    })
  );
});

describe("inhire", () => {
  it.effect(
    "names the company it asks about",
    Effect.fnUntraced(function* tenant() {
      const jobs = yield* reading(inhire, "acme", ({ headers, url }) =>
        url.endsWith("/1")
          ? { description: "Vender" }
          : {
              jobsPage: [
                {
                  displayName: headers["x-tenant"],
                  jobId: "1",
                  workplaceType: "Hybrid",
                },
              ],
            }
      );
      expect(jobs).toMatchObject([
        { description: "Vender", title: "acme", workplace: "hybrid" },
      ]);
    })
  );
});

describe("paycor", () => {
  it.effect(
    "reads a job from its page's labelled parts",
    Effect.fnUntraced(function* parts() {
      const jobs = yield* reading(paycor, "c1", ({ url }) =>
        url.includes("CareerHome")
          ? '<a href="https://recruitingbypaycor.com/career/JobIntroduction.action?clientId=c1&amp;id=j1&amp;lang=en">Role</a>'
          : `<table><tr><td id="gnewtonJobPosition"><b>Position:</b>&nbsp; Welder: Nights</td></tr>
             <tr><td id="gnewtonJobLocationInfo">Fremont, CA</td></tr>
             <tr><td id="gnewtonJobPayRange"><b>Pay Range:</b> $28.00 - $30.72 per hour</td></tr>
             <tr><td id="gnewtonJobDescriptionText">Weld</td></tr></table>`
      );
      expect(jobs).toMatchObject([
        {
          description: "Weld",
          id: "j1",
          locations: [{ name: "Fremont, CA" }],
          pay: [{ currency: "USD", kind: "hourly" }],
          title: "Welder: Nights",
        },
      ]);
    })
  );
});

describe("ukg", () => {
  it.effect(
    "reads a job's text from the script on its page",
    Effect.fnUntraced(function* text() {
      const jobs = yield* reading(
        ukg,
        "recruiting.ultipro.com/a/JobBoard/b",
        ({ method }) =>
          method === "POST"
            ? {
                opportunities: [
                  {
                    Id: "1",
                    Locations: [{ LocalizedName: "Field" }],
                    Title: "Engineer",
                  },
                ],
              }
            : 'new CandidateOpportunityDetail({"Description":"Build (fast);"});'
      );
      expect(jobs).toMatchObject([
        { description: "Build (fast);", locations: [{ name: "Field" }] },
      ]);
    })
  );
});

describe("keka", () => {
  it.effect(
    "takes a place that names no country to be in India",
    Effect.fnUntraced(function* india() {
      const jobs = yield* reading(keka, "acme", () => [
        {
          id: 7,
          jobLocations: [
            { city: "Bhopal", state: "MP" },
            { city: "Leeds", countryName: "United Kingdom" },
          ],
          title: "Engineer",
        },
      ]);
      expect(jobs[0]?.locations).toStrictEqual([
        { address: "Bhopal, MP, IN", country: "IN", name: "Bhopal, MP, IN" },
        {
          address: "Leeds, United Kingdom",
          name: "Leeds, United Kingdom",
        },
      ]);
    })
  );
});

describe("a board it cannot read", () => {
  it.effect(
    "is not taken for a missing one",
    Effect.fnUntraced(function* changed() {
      const failure = yield* Effect.flip(
        reading(keka, "acme", () => [{ id: 1, title: null }])
      );
      expect(isMissing(failure)).toBe(false);
    })
  );
});

describe("an unknown company", () => {
  it.effect.each([
    ["keka", keka, () => new Response("<!DOCTYPE html>")],
    [
      "paylocity",
      paylocity,
      () =>
        Object.defineProperty(new Response("Job not found"), "url", {
          value: "https://recruiting.paylocity.com/Recruiting/jobs/JobNotFound",
        }),
    ],
    ["polymer", polymer, () => refuse(422)],
    ["zoho", zoho, () => new Response("<html></html>")],
  ] as const)("is a missing board to %s", ([, { postings }, answer]) =>
    Effect.gen(function* unknown() {
      const failure = yield* Effect.flip(
        postings("nobody").pipe(
          Effect.provide([web(answer).layer, memory().layer])
        )
      );
      expect(isMissing(failure)).toBe(true);
    })
  );
});
