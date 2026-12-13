import { describe, expect, it } from "@effect/vitest";
import type { Place } from "@portfolio/core/places";
import type { Salary } from "@portfolio/core/salary";

import type { Posting } from "../src/ats/connector.ts";
import { describe as described } from "../src/description.ts";
import { isPlaceholder, normalize, normalizeBoard } from "../src/normalize.ts";

const company = {
  domain: "acme.com",
  investors: [],
  name: "Acme",
  slug: "acme",
};
const board = { ats: "lever", board: "acme" } as const;

const posted = (posting: Partial<Posting>): Posting => ({
  department: "",
  description: "",
  employment: "",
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
  {
    currencies = [],
    places = [],
  }: { currencies?: readonly string[]; places?: readonly Place[] } = {}
) =>
  normalize(
    company,
    board,
    posted(posting),
    { description: { blocks: [] }, level: "mid" },
    0,
    () => ({ currencies, places })
  );

const shown = (pay: readonly Salary[], ...currencies: readonly string[]) =>
  normalized({ pay }, { currencies }).detail.salary;

const role = (title: string, department = "", ...places: Place[]) =>
  normalized({ department, title }, { places }).job.role;

const PERTH = ["Oceania", "Australia", "Western Australia", "Perth, Australia"];
const KOLKATA = ["Asia", "India", "West Bengal", "Kolkata, India"];
const PORTLAND = ["North America", "United States", "Oregon", "Portland, OR"];

const flat = (max: number, currency = "USD"): Salary => ({
  currency,
  max,
  min: max,
});

describe("isPlaceholder", () => {
  it("dates a posting only by what its board says, and never after now", () => {
    expect(
      [undefined, "not a date", "1970-01-01T05:00:00Z", 1e12].map(
        (postedAt) => normalized({ postedAt }).detail.postedHour
      )
    ).toStrictEqual([null, null, 0, 0]);
  });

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
  it("files a title under one role whatever its case and spacing, and apart in another department", () => {
    expect(role(" Software  engineer", "R&D")).toBe(
      role("Software Engineer", "r&d ")
    );
    expect(role("Software Engineer", "Sales")).not.toBe(
      role("Software Engineer", "R&D")
    );
  });

  it("gives each posting of a board its description and the level the board's descriptions imply", () => {
    const jobs = normalizeBoard(
      company,
      board,
      [
        posted({
          description: "<ul><li><b>7+</b> years of experience</li></ul>",
          id: "1",
        }),
        posted({ description: "<p>Ship things</p>", id: "2" }),
      ],
      0,
      () => ({ currencies: [], places: [] })
    );
    expect(jobs.map(({ job }) => job.level)).toStrictEqual([
      "senior",
      "senior",
    ]);
    expect(jobs.map(({ detail }) => detail.description)).toStrictEqual([
      described("<ul><li><b>7+</b> years of experience</li></ul>"),
      described("<p>Ship things</p>"),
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

  it("shows no pay below what a year of work pays anywhere", () => {
    expect(shown([flat(4999)])).toBe("");
    expect(shown([flat(5000)])).toBe("$5k");
  });

  it("shows no pay above what a year of work pays anyone", () => {
    expect(shown([flat(2_000_000)])).toBe("$2M");
    expect(shown([flat(2_000_001)])).toBe("");
    expect(shown([flat(200_000_000, "JPY")])).toBe("¥200M");
    expect(shown([flat(400_000_000, "JPY")])).toBe("");
  });

  it("keeps pay in a currency it cannot convert, however large", () => {
    expect(shown([flat(400_000_000, "VND")])).toBe("VND 400M");
  });

  it("shows the first pay a board states in the money of a country the posting is in", () => {
    const pay = [flat(160_000), flat(90_000, "GBP"), flat(110_000, "GBP")];
    expect(shown(pay, "GBP")).toBe("£90k");
    expect(shown(pay, "EUR", "GBP")).toBe("£90k");
    expect(shown(pay, "GBP", "USD")).toBe("$160k");
  });

  it("shows no pay when what a board states in one currency is worth many times what it states in another", () => {
    expect(shown([flat(500_000), flat(100_000, "EUR")])).toBe("$500k");
    expect(shown([flat(800_000), flat(100_000, "EUR")])).toBe("");
    expect(shown([flat(100_000, "EUR"), flat(800_000)], "EUR")).toBe("");
    expect(shown([flat(1_400_000), flat(230_000_000, "COP")], "MXN")).toBe("");
  });

  it("lets pay in one currency differ, and pay it cannot convert", () => {
    expect(shown([flat(140_000), flat(15_000)])).toBe("$140k");
    expect(shown([flat(160_000), flat(9_000_000_000, "VND")])).toBe("$160k");
    expect(shown([flat(140_000), flat(15_000), flat(100_000, "EUR")])).toBe(
      "$140k"
    );
  });

  it("shows the first pay a board states when none is in the money of the posting's countries", () => {
    const pay = [flat(160_000), flat(90_000, "GBP")];
    expect(shown(pay)).toBe("$160k");
    expect(shown(pay, "CHF")).toBe("$160k");
    expect(shown([flat(2000), flat(90_000, "GBP")])).toBe("£90k");
  });
});
