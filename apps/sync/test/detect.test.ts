import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { Guessing, detect, findBoards, namedAfter } from "../src/ats/detect.ts";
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
        <a href="https://jobs.eu.lever.co/pigment">Role</a>
        <iframe src="https://jobs.ashbyhq.com/mistral.ai/embed"></iframe>
        <a href="https://ats.rippling.com/en-US/tixr/jobs/1">Role</a>
        <a href="https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/x">Role</a>
      `)
    ).toStrictEqual([
      "ashby:mistral.ai",
      "greenhouse:vercel",
      "greenhouse:figma",
      "lever:palantir",
      "lever:eu:pigment",
      "rippling:tixr",
      "workday:nvidia/wd5/NVIDIAExternalCareerSite",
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

  it("ignores ATS paths that are not boards", () => {
    expect(
      boards(`
        https://boards.greenhouse.io/embed/job_app?token=1
        https://jobs.ashbyhq.com/api/non-user-graphql
        https://api.lever.co/v0/postings/
      `)
    ).toStrictEqual([]);
  });
});

const acme: Parameters<typeof detect>[0] = {
  domain: "acme.com",
  hints: [],
  name: "Acme",
};
const HOME = "https://acme.com/";
const CAREERS = "https://acme.com/careers";
const lever = (...ids: readonly string[]) =>
  ids.map((id) => `https://jobs.lever.co/${id}/1`).join(" ");
const link = (href: string) => `<a href="${href}">Careers</a>`;

const site = (
  pages: Readonly<Record<string, string>>,
  lands: Readonly<Record<string, string>> = {}
) =>
  web(({ url }) =>
    url in pages
      ? Object.defineProperty(new Response(pages[url]), "url", {
          value: lands[url] ?? url,
        })
      : refuse(404)
  );

const detected = (served: ReturnType<typeof web>, prospect = acme) =>
  detect(prospect).pipe(
    Effect.map((found) => ({
      boards: found.boards.map(({ ats, board }) => `${ats}:${board}`),
      guessed: found.guessed,
    })),
    Effect.provide([served.layer, Guessing.layer])
  );

const naming = (...ids: readonly string[]) =>
  detected(site({ [HOME]: lever(...ids) }));

const ashby = (website: string) =>
  detected(
    site({
      "https://jobs.ashbyhq.com/acme": `"organization":{"organizationId":"1","name":"Acme","publicWebsite":"${website}"}`,
    })
  );
const greenhouse = (name: string) =>
  detected(
    site({
      "https://boards-api.greenhouse.io/v1/boards/acme/jobs": JSON.stringify({
        jobs: [{ absolute_url: "", company_name: name, id: 1, title: "" }],
      }),
    })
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

describe("detect", () => {
  it.effect("ranks the hinted board named after the company first", () =>
    Effect.gen(function* hinted() {
      const served = site({});
      const found = yield* detected(served, {
        ...acme,
        hints: [lever("partnerco", "acme-labs")],
      });
      expect(found).toStrictEqual({
        boards: ["lever:acme-labs", "lever:partnerco"],
        guessed: false,
      });
      expect(served.asked).toStrictEqual([]);
    })
  );

  it.effect("takes whatever board the company's own careers page names", () =>
    Effect.gen(function* ownPage() {
      const found = yield* detected(
        site({ [CAREERS]: lever("trueml"), [HOME]: link("/careers") })
      );
      expect(found).toStrictEqual({ boards: ["lever:trueml"], guessed: false });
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
        guessed: true,
      });
      expect(
        yield* naming("one", "two", "three", "four", "acme")
      ).toStrictEqual({ boards: ["lever:acme"], guessed: false });
    })
  );

  it.effect("guesses a board only when its owner is the company", () =>
    Effect.gen(function* guessed() {
      const found = { boards: ["ashby:acme"], guessed: true };
      const nothing = { boards: [], guessed: true };
      expect(yield* ashby("https://careers.acme.com/")).toStrictEqual(found);
      expect(yield* ashby("https://notacme.com/")).toStrictEqual(nothing);
      expect(yield* ashby("https://acme.com.example.org/")).toStrictEqual(
        nothing
      );
      expect(yield* greenhouse("Acme, Inc.")).toStrictEqual({
        boards: ["greenhouse:acme"],
        guessed: true,
      });
      expect(yield* greenhouse("Acme Labs")).toStrictEqual(nothing);
    })
  );
});
