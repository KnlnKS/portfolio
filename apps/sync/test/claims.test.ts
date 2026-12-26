import { describe, expect, it } from "vitest";

import { settleClaims } from "../src/claims.ts";

const claim = (
  name: string,
  domain: string,
  investors: string[],
  board?: string,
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
  jobs: board ? [{ url }] : [],
  part,
  ref: board ? { ats: "ashby" as const, board } : null,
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

  it("keeps a namesake matched by name apart, without the jobs", () => {
    expect(
      settled(
        claim("Bird", "bird.com", ["a", "b"], "bird", true),
        claim("Bird", "bird.co", ["c"], "bird")
      )
    ).toStrictEqual([
      ["bird.com", "a+b", 0],
      ["bird.co", "c", 1],
    ]);
  });

  it("gives a board two namesakes claim to the one whose site its jobs link to, whoever has more investors", () => {
    const url = "https://www.tempo.energy/careers?job=1";
    expect(
      settled(
        claim("Tempo", "tempo.fit", ["a", "b"], "tempo", false, { url }),
        claim("Tempo Energy", "tempo.energy", ["c"], "tempo", true, { url })
      )
    ).toStrictEqual([
      ["tempo.fit", "a+b", 0],
      ["tempo.energy", "c", 1],
    ]);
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
      ["blueberry.ai", "a", 0],
      ["berry.com", "b", 0],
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
    ).toStrictEqual([
      ["rockset.com", "a+b", 0],
      ["openai.com", "c", 1],
      ["splunk.com", "a", 0],
      ["appdynamics.com", "b", 0],
    ]);
  });
});
