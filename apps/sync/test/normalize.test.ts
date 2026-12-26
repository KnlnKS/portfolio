import { describe, expect, it } from "@effect/vitest";
import type { Place } from "@portfolio/core/places";
import { Schema } from "effect";

import { unaddressed } from "../src/ats/connector.ts";
import type { Posting } from "../src/ats/connector.ts";
import {
  isPlaceholder,
  locatedBy,
  newestOfEach,
  placed,
  prepare,
} from "../src/normalize.ts";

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
      [
        "Sample Job",
        "test",
        " Dummy  Posting ",
        "Placeholder",
        "Sales Associate (Template)",
        "India Job Template",
        "Default TemplateWire Engineer",
      ].every(isPlaceholder)
    ).toBe(true);
    expect(
      [
        "Test Engineer",
        "Product Specialist, Models & Templates",
        "Sample Coordinator",
        "Job Sample",
        "General Application",
        "<insert your dream job here>",
      ].some(isPlaceholder)
    ).toBe(false);
  });
});

describe("locatedBy", () => {
  it("places a posting in the country its description hires in only when its locations name no place, and never as countrywide for it", () => {
    const hires = "<p>Candidates must be based in the United States.</p>";
    const postings = [
      posted({ description: hires, locations: [unaddressed("Perth")] }),
      posted({ description: hires }),
      posted({}),
    ];
    expect(
      locatedBy(
        (everywhere) =>
          everywhere.map((locations) => ({
            countrywide: locations.length > 0,
            currencies: [],
            places: locations.map(({ name }) => [name]),
          })),
        prepare(postings, 0),
        postings.map(({ locations }) => locations)
      ).map(({ countrywide, places }) => [places, countrywide])
    ).toStrictEqual([
      [[["Perth"]], true],
      [[["United States"]], false],
      [[], false],
    ]);
  });
});

const placesOf = (title: string, ...names: readonly string[]) => {
  const postings = [
    posted({ title, locations: names.map((name) => unaddressed(name)) }),
  ];
  return locatedBy(
    (everywhere) =>
      everywhere.map((locations) => ({
        countrywide: false,
        currencies: [],
        places: locations.map(({ name }) => name.split(" › ")),
      })),
    prepare(postings, 0, "Fallback"),
    postings.map(({ locations }) => locations)
  ).flatMap(({ places }) => places.map((place) => place.join(" › ")));
};

describe("locatedBy its title", () => {
  it.each([
    ["Analyst (Madrid based)", "Madrid"],
    ["Analyst - Madrid based", "Madrid"],
    ["Analyst (Remote, based in Madrid)", "Madrid"],
    ["Analyst (Relocation to Madrid)", "Madrid"],
  ])(
    "places %s where its title says, not where its board does",
    (title, at) => {
      expect(placesOf(title, "Rome")).toStrictEqual([at]);
    }
  );

  it.each([
    "Value-Based Care Lead",
    "Engineer, Model-Based Design",
    "Account Based Marketing Lead",
  ])("reads no place in %s", (title) => {
    expect(placesOf(title, "Rome")).toStrictEqual(["Rome"]);
  });

  it("tells two countries of one region apart", () => {
    expect(
      placesOf("Analyst (Europe › Spain based)", "Europe › Italy")
    ).toStrictEqual(["Europe › Spain"]);
  });

  it("keeps a board's place inside the one its title names", () => {
    expect(placesOf("Analyst (Spain based)", "Spain › Madrid")).toStrictEqual([
      "Spain › Madrid",
    ]);
  });

  it("takes the place given for the company when neither says", () => {
    expect(placesOf("Analyst")).toStrictEqual(["Fallback"]);
    expect(placesOf("Analyst", "Rome")).toStrictEqual(["Rome"]);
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

  it("takes a job's workplace from its board, then its places, then its title, then its description, then whether it names only whole countries and is no trade, else on-site, and an on-site one from a description of a hybrid week too", () => {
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
        normalized(
          { title: "Field Service Technician" },
          [["North America", "United States"]],
          true
        ),
        normalized({ locations: [{ address: "", name: "Berlin" }] }),
        normalized({ description: hybrid, workplace: "onsite" }),
        normalized({
          description: hybrid,
          locations: [{ address: "", name: "Ann Arbor, MI - Onsite" }],
        }),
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
      "onsite",
      "hybrid",
      "hybrid",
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

describe("newestOfEach", () => {
  it.prop(
    "keeps one row for each title and set of places, the newest posted",
    {
      rows: Schema.Array(
        Schema.Struct({
          backwards: Schema.Boolean,
          both: Schema.Boolean,
          postedAt: Schema.NullOr(Schema.Literals([1, 2, 3])),
          title: Schema.Literals(["Engineer", "engineer", "Designer"]),
        })
      ),
    },
    ({ rows }) => {
      const jobs = rows.map(({ backwards, both, postedAt, title }, id) => {
        const two = backwards ? [PERTH, PORTLAND] : [PORTLAND, PERTH];
        const [job] = prepare([posted({ id: String(id), title })], 0).map(
          (one) =>
            placed(one, {
              countrywide: false,
              currencies: [],
              places: both ? two : [PERTH],
            })
        );
        return job ? [{ ...job, postedAtMillis: postedAt }] : [];
      });
      const same = (a: number, b: number) =>
        rows[a]?.title.toLowerCase() === rows[b]?.title.toLowerCase() &&
        rows[a]?.both === rows[b]?.both;
      const when = (id: number) => rows[id]?.postedAt ?? 0;
      const newest = rows.flatMap((_, id) =>
        rows.some(
          (__, other) =>
            same(id, other) &&
            (when(other) > when(id) || (when(other) === when(id) && other > id))
        )
          ? []
          : [String(id)]
      );
      expect(
        new Set(newestOfEach(jobs.flat()).map(({ posting }) => posting))
      ).toStrictEqual(new Set(newest));
    },
    { arbitrary: { size: 12 } }
  );
});
