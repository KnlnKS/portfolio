import { describe, expect, it } from "@effect/vitest";

import { settleClaims } from "../src/claims.ts";

const claim = (
  name: string,
  domain: string,
  investors: string[],
  board: string,
  guessed = false,
  { part = "", url = "https://jobs.example/1" } = {}
) => ({
  company: {
    description: "",
    domain,
    investors,
    name,
    slug: domain,
    status: "private" as const,
  },
  guessed,
  jobs: [{ url, requisition: url }],
  part,
  ref: { ats: "ashby" as const, board },
});

const settled = (...claims: ReturnType<typeof claim>[]) =>
  settleClaims(claims).map(({ company, jobs }) => [
    company.domain,
    company.investors.join("+"),
    jobs.length,
  ]);

describe("settleClaims", () => {
  it("folds one company's domains together when each site shows the board", () => {
    expect(
      settled(
        claim("Cognition", "cognition.ai", ["a", "b"], "cognition"),
        claim("Cognition", "cognition.com", ["c"], "cognition"),
        claim("Linear", "linear.app", ["a"], "linear")
      )
    ).toStrictEqual([
      ["cognition.ai", "a+b+c", 1],
      ["linear.app", "a", 1],
    ]);
  });

  it("keeps the confirmed owner without the namesake’s investors", () => {
    expect(
      settled(
        claim("Bird", "bird.com", ["a", "b"], "bird", true),
        claim("Bird", "bird.co", ["c"], "bird")
      )
    ).toStrictEqual([["bird.co", "c", 1]]);
  });

  it("gives a board two namesakes claim to the one whose site its jobs link to, whoever has more investors", () => {
    const url = "https://www.tempo.energy/careers?job=1";
    expect(
      settled(
        claim("Tempo", "tempo.fit", ["a", "b"], "tempo", false, { url }),
        claim("Tempo Energy", "tempo.energy", ["c"], "tempo", true, { url })
      )
    ).toStrictEqual([["tempo.energy", "c", 1]]);
  });

  it("gives each company the part of a shared board that is its own, and settles only claims to the same part", () => {
    expect(
      settled(
        claim("Gryps", "gryps.io", ["a"], "firm", false, { part: "Gryps" }),
        claim("Blueberry", "blueberry.ai", ["a"], "firm", false, {
          part: "Blueberry",
        }),
        claim("Berry", "berry.com", ["b"], "firm", false, {
          part: "Blueberry",
        }),
        claim("Other", "other.com", ["b"], "firm")
      )
    ).toStrictEqual([
      ["gryps.io", "a", 1],
      ["other.com", "b", 1],
    ]);
  });

  it("gives a buyer's board to the buyer, or to nobody", () => {
    expect(
      settled(
        claim("Rockset", "rockset.com", ["a", "b"], "openai"),
        claim("OpenAI", "openai.com", ["c"], "openai"),
        claim("Splunk", "splunk.com", ["a"], "cisco"),
        claim("AppDynamics", "appdynamics.com", ["b"], "cisco")
      )
    ).toStrictEqual([["openai.com", "c", 1]]);
  });
});

const site = (name: string, board: string, ...ids: string[]) => ({
  ...claim(name, `${name}.com`, [], board),
  ref: { ats: "workday" as const, board },
  jobs: ids.map((id) => ({
    requisition: id,
    url: `https://${board}/job/Paris/Engineer_${id}-2`,
  })),
});

it("keeps shared Workday requisitions on the branded board within the same tenant", () => {
  const parent = site("owner", "owner.wd1/External", "JR1234", "JR1235");
  const brand = site("brand", "owner.wd1/Brand_Careers", "JR1234");
  const other = site("other", "other.wd1/External", "JR1234");
  const shared = site(
    "parent",
    "wd1.myworkdaysite.com/recruiting/parent/Main",
    "JR1234"
  );
  const subsidiary = site(
    "brand",
    "wd1.myworkdaysite.com/recruiting/parent/Brand",
    "JR1234"
  );
  const unrelated = site(
    "other",
    "wd1.myworkdaysite.com/recruiting/other/Main",
    "JR1234"
  );
  expect(settleClaims([shared, subsidiary, unrelated])).toStrictEqual([
    subsidiary,
    unrelated,
  ]);
  expect(
    settleClaims([parent, brand, other]).map(({ jobs }) => jobs)
  ).toStrictEqual([parent.jobs.slice(1), brand.jobs, other.jobs]);
});
