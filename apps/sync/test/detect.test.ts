import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  detect,
  findBoards,
  hinted,
  namedAfter,
  names,
} from "../src/ats/detect.ts";
import { refuse, web } from "./support.ts";

const boards = (html: string) =>
  findBoards(html).map(({ ats, board }) => `${ats}:${board}`);

describe("findBoards", () => {
  it("reads every ATS's hosted, embedded and API URLs", () => {
    expect(
      boards(`
        <a href="https://job-boards.greenhouse.io/figma/jobs/123">Apply</a>
        <script src="https://boards.greenhouse.io/embed/job_board/js?for=Vercel"></script>
        <a href="https://jobs.lever.co/palantir/abc">Role</a>
        <a href="https://jobs.eu.lever.co/Pigment">Role</a>
        <iframe src="https://jobs.ashbyhq.com/mistral.ai/embed"></iframe>
        <a href="https://ats.rippling.com/en-US/tixr/jobs/1">Role</a>
        <a href="https://jobs.gem.com/ultra/am9icG9z">Role</a>
        fetch("https://api.gem.com/job_board/v0/nabla-bio/job_posts/")
        <a href="https://inco.bamboohr.com/careers/34">Role</a>
        <a href="https://www.bamboohr.com/careers">BambooHR is hiring</a>
        <a href="https://app.dover.com/jobs/castle">Careers</a>
        <a href="https://jobs.dover.com/Backbone/09dd01dd">Role</a>
        fetch("https://jobs.dover.com/api/v1/careers-page-slug/castle")
        <a href="https://www.comeet.com/jobs/oligosecurity/5A.00B">Careers</a>
      `)
    ).toStrictEqual([
      "ashby:mistral.ai",
      "bamboohr:inco",
      "comeet:oligosecurity/5a.00b",
      "dover:castle",
      "dover:backbone",
      "gem:ultra",
      "gem:nabla-bio",
      "greenhouse:vercel",
      "greenhouse:figma",
      "lever:palantir",
      "lever:eu:Pigment",
      "rippling:tixr",
    ]);
  });

  it("sees through JSON and URL escaping", () => {
    expect(
      boards(
        String.raw`{"url":"https:\/\/jobs.ashbyhq.com\/ramp","next":"?to=https%3A%2F%2Fboards.greenhouse.io%2Fbrex"}`
      )
    ).toStrictEqual(["ashby:ramp", "greenhouse:brex"]);
  });

  it("reads Rippling's embed snippet, which assembles its URL in script", () => {
    expect(
      boards(
        `var boardId = 'forterra'; frame.src = 'https://ats.rippling.com/embed/' + boardId + '/jobs';`
      )
    ).toStrictEqual(["rippling:forterra"]);
  });

  it("reads the board Rippling's job board element is set up for, attributes in any order", () => {
    expect(
      boards(`
        <div data-job-board-id="join-the-hipcamp-team" id="rr-job-board"></div>
        <div id="rr-job-board" class="mt-12" data-job-board-id="guru-careers"></div>
        <div id="rr-other" data-job-board-id="not-a-board"></div>
      `)
    ).toStrictEqual([
      "rippling:join-the-hipcamp-team",
      "rippling:guru-careers",
    ]);
  });

  it("reads a Workable account from its page, its widget and its old host, never a job's link", () => {
    expect(
      boards(`
        <a href="https://apply.workable.com/airhelp/">Careers</a>
        <script src="https://apply.workable.com/api/v1/widget/accounts/activtrak"></script>
        <a href="https://adentro.workable.com/jobs/1">Role</a>
        <a href="https://apply.workable.com/j/42280F3F66">Role</a>
      `)
    ).toStrictEqual([
      "workable:airhelp",
      "workable:activtrak",
      "workable:adentro",
    ]);
  });

  it("reads a HiBob site from a job's link", () => {
    expect(
      boards(
        `<a href="https://cloudnc.careers.hibob.com/jobs/8310fabb-3710-4872-853b-b489dfa3e5f4">Role</a>`
      )
    ).toStrictEqual(["hibob:cloudnc"]);
  });

  it("reads a Leapsome portal from its page or a job's link, never its own paths", () => {
    expect(
      boards(`
        <a href="https://jobs.leapsome.com/digitail-inc-2/jobs/talent-people-partner-2">Role</a>
        <a href="https://jobs.leapsome.com/acme">Careers</a>
        <script src="https://jobs.leapsome.com/app/public-documents/client.js"></script>
      `)
    ).toStrictEqual(["leapsome:digitail-inc-2", "leapsome:acme"]);
  });

  it("reads a Dover careers page linked by its id, and never takes Dover's own board from that link", () => {
    expect(
      boards(`
        <a href="https://app.dover.com/dover/careers/545c34b3-ffe3-4794-b26b-8e3ab2701f93">Careers</a>
        <a href="https://jobs.dover.com/dover/careers/64B57C81-9467-4ad2-9c8c-128f553157b5?src=app">Jobs</a>
      `)
    ).toStrictEqual([
      "dover:545c34b3-ffe3-4794-b26b-8e3ab2701f93",
      "dover:64b57c81-9467-4ad2-9c8c-128f553157b5",
    ]);
  });

  it("reads the company Comeet's script is set up for", () => {
    expect(
      boards(`
        COMEET.init({
          "token": "A5B487D296C487D0",
          "company-uid": "5A.00B",
          "company-name": "oligosecurity",
        });
      `)
    ).toStrictEqual(["comeet:oligosecurity/5a.00b"]);
  });

  it("reads Comeet's setup when the page carries it as an escaped string", () => {
    expect(
      boards(
        String.raw`{"children":"COMEET.init({\n \"token\": \"1B16C4BD\",\n \"company-uid\": \"B1.001\",\n \"company-name\": \"overwolf\"\n });"}`
      )
    ).toStrictEqual(["comeet:overwolf/b1.001"]);
  });

  it("reads a Workable account its widget is set up with by number", () => {
    expect(
      boards(
        `whr(document).ready(() => { whr_embed(659213, {"base":"jobs"}); });`
      )
    ).toStrictEqual(["workable:659213"]);
  });

  it("reads a Greenhouse board a page names in its settings", () => {
    expect(
      boards(`
        env: {"PUBLIC_BASE_URL":"https://block.xyz","PUBLIC_GREENHOUSE_BOARD":"block"}
        <div data-greenhouse-board-token="acme"></div>
        const greenhouseBoard = 'figma';
        greenhouse: { region: "us" }
      `)
    ).toStrictEqual([
      "greenhouse:block",
      "greenhouse:acme",
      "greenhouse:figma",
    ]);
  });

  it("reads SmartRecruiters' and Deel's hosted pages and API", () => {
    expect(
      boards(`
        <a href="https://careers.smartrecruiters.com/IFTTT">Careers</a>
        <a href="https://jobs.smartrecruiters.com/DNAnexus/744000158468109-analyst">Role</a>
        <a href="https://jobs.smartrecruiters.com/oneclick-ui/company/x">Apply</a>
        <a href="https://jobs.deel.com/job-boards/klarna">Careers</a>
        <a href="https://jobs.deel.com/c13fd56a-3062-4177-ab2c-58b8207c9956/job-details/1/overview">Role</a>
      `)
    ).toStrictEqual([
      "deel:klarna",
      "deel:c13fd56a-3062-4177-ab2c-58b8207c9956",
      "smartrecruiters:ifttt",
      "smartrecruiters:dnanexus",
    ]);
  });

  it("reads the hosted pages of JazzHR, Jobvite, Breezy and Recruitee, not their own", () => {
    expect(
      boards(`
        <a href="https://acme.applytojob.com/apply/BlyfTc8gcT/Analyst">Role</a>
        <a href="https://app.applytojob.com/login">Sign in</a>
        <a href="https://jobs.jobvite.com/careers/nlight/jobs?error=404">Careers</a>
        <a href="https://jobs.jobvite.com/egnyte/job/oV43Afwm">Role</a>
        <a href="https://jobs.jobvite.com/support/job-seeker-support">Help</a>
        <a href="https://acme.breezy.hr/p/1-analyst">Role</a> <img src="https://attachments.breezy.hr/x.png"> <a href="https://app.breezy.hr/signin">Sign in</a>
        <script src="https://acme.recruitee.com/api/offers/"></script> <script src="https://careers-analytics.recruitee.com/t.js"></script>
      `)
    ).toStrictEqual([
      "breezy:acme",
      "jazzhr:acme",
      "jobvite:nlight",
      "jobvite:egnyte",
      "recruitee:acme",
    ]);
  });

  it("reads the pages and feeds of the systems that serve a few dozen companies each, not their own sites", () => {
    const id = "3ecffcba-6b5a-4a7e-b71b-bbb54a4527ab";
    expect(
      boards(`
        <a href="https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=${id}&#038;ccId=9200_2&#038;lang=en_US">Jobs</a>
        <a href="https://workforcenow.adp.com/jobs/apply/posting.html?cid=${id}">Jobs</a>
        <a href="https://careers.kula.ai/acme/1-engineer">Role</a>
        <a href="https://acme.freshteam.com/jobs">Jobs</a> <a href="https://www.freshteam.com/jobs">Freshteam</a>
        <a href="https://app.trinethire.com/companies/1-acme/jobs/2-engineer">Role</a>
        <a href="https://acme.inhire.app/vagas">Jobs</a> fetch("https://api.inhire.app/job-posts")
        <a href="https://acme.keka.com/careers">Jobs</a> <script src="https://cdn.keka.com/app.js"></script>
        <a href="https://www.careers-page.com/acme/job/7X73">Role</a>
        <a href="https://acme.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Acme-Jobs/job/1">Role</a>
        <iframe src="https://recruitingbypaycor.com/career/iframe.action?clientId=8a78"></iframe>
        <a href="https://recruiting.paylocity.com/recruiting/jobs/All/${id}/Acme">Jobs</a>
        <a href="https://acme.jobs.personio.com/job/1">Role</a>
        <a href="https://acme.pinpointhq.com/postings/1">Role</a>
        <a href="https://jobs.polymer.co/acme/1">Role</a>
        <a href="https://recruiting2.ultipro.com/ACM1/JobBoard/${id}/?q=">Jobs</a>
        <a href="https://acme.zohorecruit.in/jobs/People/1">Role</a> <a href="https://other.zohorecruit.com">Jobs</a>
      `)
    ).toStrictEqual([
      `adp:${id}/9200_2`,
      `adp:${id}/19000101_000001`,
      "hosted:careers.kula.ai/acme",
      "hosted:acme.freshteam.com/jobs",
      "hosted:app.trinethire.com/companies/1-acme/jobs",
      "inhire:acme",
      "keka:acme",
      "manatal:acme",
      "oracle:acme.fa.us2.oraclecloud.com/Acme-Jobs",
      "paycor:8a78",
      `paylocity:${id}`,
      "personio:acme",
      "pinpoint:acme",
      "polymer:acme",
      `ukg:recruiting2.ultipro.com/acm1/jobboard/${id}`,
      "zoho:acme.zohorecruit.in/jobs/People",
      "zoho:other.zohorecruit.com/jobs/Careers",
    ]);
  });

  it("reads the board Gem's embed names, not the script that embeds it", () => {
    expect(
      boards(`
        <script>window.__gemJobBoardUrl = "https://jobs.gem.com/bigeye"</script>
        <script src="https://jobs.gem.com/gem/embed"></script>
      `)
    ).toStrictEqual(["gem:bigeye"]);
  });

  it("ignores ATS paths that are not boards", () => {
    expect(
      boards(`
        https://boards.greenhouse.io/embed/job_app?token=1
        https://jobs.ashbyhq.com/api/non-user-graphql
        https://api.lever.co/v0/postings/
        https://careers.breezy.hr/ https://static.eu.breezy.hr/app.js
      `)
    ).toStrictEqual([]);
  });
});

const acme: Parameters<typeof detect>[0] = {
  domain: "acme.com",
  name: "Acme",
};
const HOME = "https://acme.com/";
const CAREERS = "https://acme.com/careers";
const lever = (...ids: readonly string[]) =>
  ids.map((id) => `https://jobs.lever.co/${id}/1`).join(" ");
const link = (href: string) => `<a href="${href}">Careers</a>`;
const script = (name: string) => `<script src="/js/${name}.js"></script>`;
const jobs = (id: number) =>
  `<a href="/apply?gh_jid=${id}">Role</a><a href="https://apply.workable.com/j/${id}A">Role</a>`;

const site = (
  pages: Readonly<Record<string, string | Response>>,
  lands: Readonly<Record<string, string>> = {}
) =>
  web(({ url }) => {
    const page = pages[url];
    if (page === undefined || page instanceof Response) {
      return page ?? refuse(404);
    }
    return Object.defineProperty(new Response(page), "url", {
      value: lands[url] ?? url,
    });
  });

const detected = (served: ReturnType<typeof web>, prospect = acme) =>
  detect(prospect).pipe(
    Effect.map((found) => ({
      boards: found.boards.map(({ ats, board }) => `${ats}:${board}`),
      guessed: found.guessed,
    })),
    Effect.provide(served.layer)
  );

const naming = (...ids: readonly string[]) =>
  detected(site({ [HOME]: lever(...ids) }));

const ashby = (website: string) =>
  detected(
    site({
      "https://jobs.ashbyhq.com/acme": `window.__appData = {"organization":{"publicWebsite":"${website}"}};`,
    })
  );
const greenhouse = (
  { content = "", page = "<h1>Acme</h1>" as string | Response, url = "" },
  lands?: string
) =>
  detected(
    site(
      {
        "https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true":
          JSON.stringify({
            jobs: [{ absolute_url: url, content, id: 1, title: "" }],
          }),
        "https://job-boards.greenhouse.io/embed/job_board?for=acme": page,
        ...(lands ? { [HOME]: "" } : {}),
      },
      lands ? { [HOME]: lands } : {}
    )
  );

describe("namedAfter", () => {
  it("reads a board id whose spaces are URL-escaped", () => {
    expect(
      namedAfter(
        { ats: "ashby", board: "the%20browser%20company" },
        { domain: "arc.net", name: "The Browser Company" }
      )
    ).toBe(true);
  });
});

describe("names", () => {
  it("finds a site only as a whole host or a parent of one", () => {
    expect(
      [
        "acme.com",
        "jobs@acme.com",
        "https://careers.acme.com/x",
        "ACME.COM.",
      ].map((text) => names(text, "acme.com"))
    ).toStrictEqual([true, true, true, true]);
    expect(
      [
        "notacme.com",
        "acme.company",
        "acme.com.example.org",
        "acme-co.com",
      ].map((text) => names(text, "acme.com"))
    ).toStrictEqual([false, false, false, false]);
  });
});

describe("hinted", () => {
  it("ranks the hinted board named after the company first", () => {
    expect(hinted(acme, [lever("partnerco", "acme-labs")])).toStrictEqual([
      { ats: "lever", board: "acme-labs" },
      { ats: "lever", board: "partnerco" },
    ]);
  });

  it("takes for an acquired company only the board named after it, the other being its buyer's", () => {
    expect(
      hinted({ ...acme, status: "acquired" }, [lever("buyerco", "acme-labs")])
    ).toStrictEqual([{ ats: "lever", board: "acme-labs" }]);
  });
});

describe("detect", () => {
  it.effect.each([
    ["/team#careers", "https://acme.com/team"],
    ["/work?a=1&amp;tab=careers", "https://acme.com/work?a=1&tab=careers"],
  ] as const)("follows a careers link written %s", ([href, page]) =>
    Effect.gen(function* followed() {
      const found = yield* detected(
        site({ [HOME]: link(href), [page]: lever("acme") })
      );
      expect(found.boards).toStrictEqual(["lever:acme"]);
    })
  );

  it.effect("takes only its namesake from a page on somebody else's site", () =>
    Effect.gen(function* elsewhere() {
      const found = yield* detected(
        site({
          [HOME]: link("https://jobs.example.org/"),
          "https://jobs.example.org/": lever("staffing", "acme-eu"),
        })
      );
      expect(found).toStrictEqual({
        boards: ["lever:acme-eu"],
        guessed: false,
      });
    })
  );

  it.effect("keeps looking past a page that names only other employers", () =>
    Effect.gen(function* onward() {
      const found = yield* detected(
        site({
          [HOME]: link("https://jobs.example.org/"),
          "https://jobs.example.org/": `${lever("staffing")} ${link("https://acme.com/open-roles")}`,
          "https://acme.com/open-roles": lever("trueml"),
        })
      );
      expect(found).toStrictEqual({ boards: ["lever:trueml"], guessed: false });
    })
  );

  it.effect("does not treat a buyer's listings as the acquired company's", () =>
    Effect.gen(function* acquired() {
      const found = yield* detected(
        site(
          { [HOME]: link("/careers/engineer") },
          { [HOME]: "https://buyer.com/careers" }
        ),
        { ...acme, status: "acquired" }
      );
      expect(found.boards).toStrictEqual([]);
    })
  );

  it.effect("counts the site its address forwards to as its own", () =>
    Effect.gen(function* forwarded() {
      const found = yield* detected(
        site(
          {
            [HOME]: link("https://www.newco.com/careers"),
            "https://www.newco.com/careers": lever("trueml"),
          },
          { [HOME]: "https://www.newco.com/" }
        )
      );
      expect(found).toStrictEqual({ boards: ["lever:trueml"], guessed: false });
    })
  );

  it.effect("counts a page its own address forwards to as its own", () =>
    Effect.gen(function* sentOn() {
      const found = yield* detected(
        site(
          { [CAREERS]: lever("trueml"), [HOME]: link("/careers") },
          { [CAREERS]: "https://careers.example.org/acme" }
        )
      );
      expect(found).toStrictEqual({ boards: ["lever:trueml"], guessed: false });
    })
  );

  it.effect("counts a page that lands on its site as its own", () =>
    Effect.gen(function* landed() {
      const found = yield* detected(
        site(
          {
            [HOME]: link("https://short.example/careers"),
            "https://short.example/careers": lever("trueml"),
          },
          { "https://short.example/careers": "https://jobs.acme.com/" }
        )
      );
      expect(found).toStrictEqual({ boards: ["lever:trueml"], guessed: false });
    })
  );

  it.effect("reads its own page of many employers as nobody's board", () =>
    Effect.gen(function* listing() {
      expect(yield* naming("one", "two", "three")).toStrictEqual({
        boards: ["lever:one", "lever:two", "lever:three"],
        guessed: false,
      });
      expect(yield* naming("one", "two", "three", "four")).toStrictEqual({
        boards: [],
        guessed: false,
      });
      expect(
        yield* naming("one", "two", "three", "four", "acme")
      ).toStrictEqual({ boards: ["lever:acme"], guessed: false });
    })
  );

  it.effect("counts a board once however many ways a page names it", () =>
    Effect.gen(function* repeated() {
      const page = [
        "https://boards.greenhouse.io/trueml",
        "https://boards.greenhouse.io/embed/job_board?for=trueml",
        "https://boards-api.greenhouse.io/v1/boards/trueml/jobs",
        'greenhouse_board: "trueml"',
      ].join("\n");
      expect(yield* detected(site({ [HOME]: page }))).toStrictEqual({
        boards: ["greenhouse:trueml"],
        guessed: false,
      });
    })
  );

  it.effect("guesses a board only when its owner is the company", () =>
    Effect.gen(function* guessed() {
      const found = { boards: ["ashby:acme"], guessed: true };
      const nothing = { boards: [], guessed: false };
      expect(yield* ashby("https://careers.acme.com/")).toStrictEqual(found);
      expect(yield* ashby("https://notacme.com/")).toStrictEqual(nothing);
      expect(yield* ashby("https://acme.com.example.org/")).toStrictEqual(
        nothing
      );
    })
  );

  it.effect(
    "guesses a Greenhouse board only when it names the company's site",
    () =>
      Effect.gen(function* named() {
        const found = { boards: ["greenhouse:acme"], guessed: true };
        const nothing = { boards: [], guessed: false };
        expect(yield* greenhouse({})).toStrictEqual(nothing);
        expect(
          yield* greenhouse({
            page: refuse(403),
            url: "https://careers.acme.com/",
          })
        ).toStrictEqual(found);
        expect(
          yield* greenhouse({ url: "https://careers.acme.com/?gh_jid=1" })
        ).toStrictEqual(found);
        expect(
          yield* greenhouse({
            content: "&lt;a href=&quot;https://www.acme.com&quot;&gt;",
          })
        ).toStrictEqual(found);
        expect(
          yield* greenhouse({ page: `<a href="https://acme.com">Acme</a>` })
        ).toStrictEqual(found);
        expect(
          yield* greenhouse({ url: "https://careers.acme.io/" })
        ).toStrictEqual(nothing);
        expect(
          yield* greenhouse(
            { url: "https://careers.acme.io/" },
            "https://acme.io/"
          )
        ).toStrictEqual(found);
      })
  );

  it.effect(
    "guesses no Greenhouse board with a dot in its id, but one with a dash",
    () =>
      Effect.gen(function* dotted() {
        const served = site({});
        yield* detected(served, { ...acme, name: "Acme Labs" });
        expect(
          served.asked
            .map(({ url }) => url)
            .filter((url) => !url.startsWith(HOME))
            .toSorted()
        ).toStrictEqual([
          "https://boards-api.greenhouse.io/v1/boards/acme-labs/jobs?content=true",
          "https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true",
          "https://boards-api.greenhouse.io/v1/boards/acmelabs/jobs?content=true",
          "https://jobs.ashbyhq.com/acme",
          "https://jobs.ashbyhq.com/acme-labs",
          "https://jobs.ashbyhq.com/acme.com",
          "https://jobs.ashbyhq.com/acmelabs",
        ]);
      })
  );

  it.effect.each([
    [
      "a Greenhouse job id",
      `<a href="/careers/apply/?gh_jid=8352717">Designer</a>`,
      "https://boards.greenhouse.io/embed/job_app?token=8352717",
      "https://job-boards.greenhouse.io/embed/job_app?for=dibs&token=8352717",
      "greenhouse:dibs",
    ],
    [
      "a Workable job's short link",
      `<a href="https://apply.workable.com/j/96D3C67C3E">Role</a>`,
      "https://apply.workable.com/j/96D3C67C3E",
      "https://apply.workable.com/panorama-education/j/96D3C67C3E",
      "workable:panorama-education",
    ],
  ] as const)(
    "follows %s on its own page to the board it belongs to",
    ([, page, job, landsOn, board]) =>
      Effect.gen(function* followed() {
        const found = yield* detected(
          site({ [HOME]: page, [job]: "" }, { [job]: landsOn })
        );
        expect(found).toStrictEqual({ boards: [board], guessed: false });
      })
  );

  it.effect("follows no job that a page on somebody else's site names", () =>
    Effect.gen(function* foreignLead() {
      const found = yield* detected(
        site(
          {
            [HOME]: link("https://jobs.example.org/"),
            "https://apply.workable.com/j/96D3C67C3E": "",
            "https://jobs.example.org/": `<a href="https://apply.workable.com/j/96D3C67C3E">Role</a>`,
          },
          {
            "https://apply.workable.com/j/96D3C67C3E":
              "https://apply.workable.com/staffing/j/96D3C67C3E",
          }
        )
      );
      expect(found).toStrictEqual({ boards: [], guessed: false });
    })
  );

  it.effect(
    "reads the scripts only its careers page loads when no page names a board",
    () =>
      Effect.gen(function* scripts() {
        const shared = Array.from(
          { length: 9 },
          (_, at) => `<script src="/_next/static/chunks/${at}.js"></script>`
        ).join("");
        const found = yield* detected(
          site({
            "https://acme.com/_next/static/chunks/page-1f.js": `fetch("https://api.lever.co/v0/postings/trueml")`,
            [CAREERS]: `${shared}<script src="/_next/static/chunks/page-1f.js"></script>`,
            [HOME]: `${shared}${link("/careers")}`,
          })
        );
        expect(found).toStrictEqual({
          boards: ["lever:trueml"],
          guessed: false,
        });
      })
  );

  it.effect(
    "reads first the scripts whose path speaks of jobs or names a system as a whole word",
    () =>
      Effect.gen(function* spoken() {
        const chunks = Array.from({ length: 8 }, (_, at) =>
          script(`chunk-${at}`)
        ).join("");
        const served = site({
          "https://acme.com/js/greenhouse.js": lever("trueml"),
          [CAREERS]: `${chunks}${script("management")}${script("greenhouse")}`,
          [HOME]: link("/careers"),
        });
        expect(yield* detected(served)).toStrictEqual({
          boards: ["lever:trueml"],
          guessed: false,
        });
        expect(served.asked.map(({ url }) => url)).not.toContain(
          "https://acme.com/js/management.js"
        );
      })
  );

  it.effect("reads no script that somebody else's site serves", () =>
    Effect.gen(function* foreign() {
      const found = yield* detected(
        site({
          "https://cdn.example.org/jobs.js": lever("trueml"),
          [CAREERS]: `<script src="https://cdn.example.org/jobs.js"></script>`,
          [HOME]: link("/careers"),
        })
      );
      expect(found).toStrictEqual({ boards: [], guessed: false });
    })
  );

  it.effect(
    "follows the first job of each system on a page, and three jobs at most from a round of pages",
    () =>
      Effect.gen(function* fewLeads() {
        const served = site({
          "https://acme.com/jobs": jobs(3),
          "https://acme.com/join-us": jobs(4),
          [CAREERS]: `${jobs(1)}${jobs(2)}`,
          [HOME]: `${link("/careers")}${link("/jobs")}${link("/join-us")}`,
        });
        yield* detected(served);
        expect(
          served.asked
            .map(({ url }) => url)
            .filter((url) => /token=|\/j\//u.test(url))
        ).toStrictEqual([
          "https://boards.greenhouse.io/embed/job_app?token=1",
          "https://apply.workable.com/j/1A",
          "https://boards.greenhouse.io/embed/job_app?token=3",
        ]);
      })
  );

  it.effect(
    "takes the three of the company's own pages that list the most jobs, only when no other board is found or guessed",
    () =>
      Effect.gen(function* listing() {
        const roles = (...slugs: readonly string[]) =>
          slugs.map((slug) => link(`/careers/${slug}`)).join("");
        const pages = {
          [HOME]: `${link("/careers")}${link("/jobs")}${link("https://elsewhere.com/jobs")}${roles("cook")}`,
          [CAREERS]: `${roles("pilot", "welder")}${script("jobs")}`,
          "https://acme.com/careers/pilot": roles("welder"),
          "https://acme.com/careers/welder": roles("pilot"),
          "https://acme.com/js/jobs.js": roles("a", "b", "c"),
          "https://acme.com/jobs": roles("pilot", "welder"),
          "https://elsewhere.com/jobs": roles("a", "b", "c"),
        };
        const lands = { "https://acme.com/jobs": CAREERS };
        expect(yield* detected(site(pages, lands))).toStrictEqual({
          boards: [
            `careers:${CAREERS}`,
            `careers:${HOME}`,
            "careers:https://acme.com/careers/pilot",
          ],
          guessed: false,
        });
        expect(
          yield* detected(
            site(
              {
                ...pages,
                [HOME]: `${pages[HOME]}<a href="https://www.ycombinator.com/companies/acme/jobs">Jobs</a>`,
              },
              lands
            )
          )
        ).toMatchObject({
          boards: [
            "yc:acme",
            `careers:${CAREERS}`,
            `careers:${HOME}`,
            expect.any(String),
          ],
        });
        expect(
          yield* detected(
            site({ ...pages, [CAREERS]: roles("pilot") + lever("acme") })
          )
        ).toStrictEqual({ boards: ["lever:acme"], guessed: false });
      })
  );
});
