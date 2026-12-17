import { describe, expect, it } from "@effect/vitest";
import type { Place } from "@portfolio/core/places";

import type { Posting } from "../src/ats/connector.ts";
import { isPlaceholder, placed, prepare } from "../src/normalize.ts";

const posted = (posting: Partial<Posting>): Posting => ({
  department: "",
  description: "",
  id: "1",
  locations: [],
  pay: [],
  title: "Engineer",
  url: "https://jobs.example/1",
  workplace: null,
  ...posting,
});

const normalized = (
  posting: Partial<Posting>,
  places: readonly Place[] = [],
  countrywide = false
) =>
  prepare([posted(posting)], 0).map((job) =>
    placed(job, { countrywide, currencies: [], places })
  )[0];

const role = (title: string, department = "", ...places: Place[]) =>
  normalized({ department, title }, places)?.role;

const teamed = (team?: string) =>
  normalized({
    department: "Careers Engineering",
    team,
    title: "Strategic Projects Lead",
  })?.fn;

const PERTH = ["Oceania", "Australia", "Western Australia", "Perth, Australia"];
const KOLKATA = ["Asia", "India", "West Bengal", "Kolkata, India"];
const PORTLAND = ["North America", "United States", "Oregon", "Portland, OR"];

describe("isPlaceholder", () => {
  it("knows a posting that only stands in for one, and no job named after testing or samples", () => {
    expect(
      ["Sample Job", "test", " Dummy  Posting ", "Placeholder"].map(
        isPlaceholder
      )
    ).toStrictEqual([true, true, true, true]);
    expect(
      [
        "Test Engineer",
        "Sample Coordinator",
        "Job Sample",
        "General Application",
        "<insert your dream job here>",
      ].map(isPlaceholder)
    ).toStrictEqual([false, false, false, false, false]);
  });
});

describe("normalize", () => {
  it("dates a posting only by what its board says, and never after now", () => {
    expect(
      [undefined, "not a date", "1970-01-01T05:00:00Z", 1e12].map(
        (postedAt) => normalized({ postedAt })?.postedAtMillis
      )
    ).toStrictEqual([null, null, 0, 0]);
  });

  it("files a title under one role whatever its case and spacing, and apart in another department", () => {
    expect(role(" Software  engineer", "R&D")).toBe(
      role("Software Engineer", "r&d ")
    );
    expect(role("Software Engineer", "Sales")).not.toBe(
      role("Software Engineer", "R&D")
    );
  });

  it("reads a function from the posting's team before its department", () => {
    expect([
      teamed("Delivery Operations"),
      teamed("Benchmarks"),
      teamed(),
    ]).toStrictEqual(["operations", "engineering", "engineering"]);
  });

  it("gives each posting of a board the level the board's descriptions imply", () => {
    const jobs = prepare(
      [
        posted({
          description: "<ul><li><b>7+</b> years of experience</li></ul>",
          id: "1",
        }),
        posted({ description: "<p>Ship things</p>", id: "2" }),
      ],
      0
    );
    expect(jobs.map(({ level }) => level)).toStrictEqual(["senior", "senior"]);
  });

  it("takes a job's workplace from its board, then its places, then its title, then its description, then whether it names only whole countries, else on-site", () => {
    const hybrid = "<p>You will spend three days a week in our office.</p>";
    expect(
      [
        normalized({ description: hybrid, workplace: "remote" }),
        normalized({
          description: hybrid,
          locations: [{ address: "", name: "Remote - US" }],
        }),
        normalized({
          locations: [{ address: "", name: "Ann Arbor, MI - Onsite" }],
          title: "Manager, Remote Rider Assistance",
        }),
        normalized({ description: hybrid }, [], true),
        normalized({ description: "<p>#LI-Hybrid</p>" }),
        normalized({ title: "Senior Distributed Systems Engineer" }),
        normalized({ description: "<p>This is not a remote role.</p>" }),
        normalized({}, [["North America", "United States"]], true),
        normalized({ locations: [{ address: "", name: "Berlin" }] }),
      ].map((job) => job?.workplace)
    ).toStrictEqual([
      "remote",
      "remote",
      "onsite",
      "hybrid",
      "hybrid",
      "onsite",
      "onsite",
      "remote",
      "onsite",
    ]);
  });

  it("files a title under one role whatever place of its own it ends with", () => {
    expect([
      role("Clinical Provider (Kolkata, India)", "", KOLKATA),
      role("Regional Manager - Portland, OR", "", PORTLAND),
      role("Key Holder, Perth, #407", "", PERTH),
      role("Field Rep | Greater Perth Area", "", PERTH),
    ]).toStrictEqual([
      role("Clinical Provider (Perth, Australia)", "", PERTH),
      role("Regional Manager", "", KOLKATA),
      role("Key Holder"),
      role("Field Rep"),
    ]);
    for (const [named, plain] of [
      [role("Engineer - Remote", "", PERTH), role("Engineer")],
      [role("Engineer (Platform)", "", PERTH), role("Engineer")],
      [role("Engineer - Portland, OR", "", PERTH), role("Engineer")],
      [role("Engineer, Perth Platform", "", PERTH), role("Engineer")],
    ]) {
      expect(named).not.toBe(plain);
    }
  });
});
