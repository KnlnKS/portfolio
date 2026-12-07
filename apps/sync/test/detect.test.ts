import { describe, expect, it } from "vitest";

import { findBoards, namedAfter } from "../src/ats/detect.ts";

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

  it("ranks the board named after the company first", () => {
    const found = findBoards(
      "https://jobs.lever.co/partnerco https://jobs.lever.co/acme-labs",
      { domain: "acme.com", hints: [], name: "Acme" }
    );
    expect(found[0]?.board).toBe("acme-labs");
  });
});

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
