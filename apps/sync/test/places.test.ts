import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import type { Geography } from "../src/geonames.ts";
import { gazetteer } from "../src/places.ts";

const geography: Geography = {
  cities: [
    ["San Francisco", "San Francisco", "San Fran", "US", "CA", 870_000],
    ["South San Francisco", "South San Francisco", "", "US", "CA", 66_000],
    ["New York City", "New York City", "Big Apple", "US", "NY", 8_800_000],
    ["Rochester", "Rochester", "", "US", "NY", 210_000],
    ["Portland", "Portland", "Portland,PDX", "US", "OR", 650_000],
    ["Portland", "Portland", "", "US", "NY", 1100],
    ["Portland", "Portland", "", "US", "ME", 68_000],
    ["Bastrop", "Bastrop", "", "US", "TX", 8000],
    ["Bastrop", "Bastrop", "", "US", "LA", 9000],
    ["Austin", "Austin", "Waterloo", "US", "TX", 960_000],
    ["Waterloo", "Waterloo", "", "CA", "08", 105_000],
    ["Rome", "Rome", "Roma", "IT", "", 2_300_000],
    ["Roma", "Roma", "", "LS", "", 14_000],
    ["London", "London", "Londres", "GB", "ENG", 8_900_000],
    ["Evesham", "Evesham", "", "GB", "ENG", 23_000],
    ["Manchester", "Manchester", "", "GB", "ENG", 550_000],
    ["Oxford", "Oxford", "", "GB", "ENG", 150_000],
    ["Toronto", "Toronto", "", "CA", "08", 2_700_000],
    ["Vancouver", "Vancouver", "", "CA", "02", 660_000],
    ["Bengaluru", "Bengaluru", "Bangalore,Bengalooru", "IN", "19", 8_400_000],
    ["Berlin", "Berlin", "", "DE", "16", 3_400_000],
    ["Munich", "Munich", "Muenchen,München", "DE", "02", 1_500_000],
    ["Singapore", "Singapore", "", "SG", "", 5_600_000],
  ],
  countries: [
    ["US", "USA", "United States", 331_000_000, "NA"],
    ["CA", "CAN", "Canada", 38_000_000, "NA"],
    ["GB", "GBR", "United Kingdom", 67_000_000, "EU"],
    ["DE", "DEU", "Germany", 83_000_000, "EU"],
    ["NL", "NLD", "The Netherlands", 17_000_000, "EU"],
    ["IN", "IND", "India", 1_400_000_000, "AS"],
    ["SG", "SGP", "Singapore", 5_600_000, "AS"],
    ["MA", "MAR", "Morocco", 37_000_000, "AF"],
    ["IT", "ITA", "Italy", 59_000_000, "EU"],
    ["LS", "LSO", "Lesotho", 2_000_000, "AF"],
  ],
  regions: [
    ["US.CA", "California", "California"],
    ["US.NY", "New York", "New York"],
    ["US.TX", "Texas", "Texas"],
    ["US.LA", "Louisiana", "Louisiana"],
    ["US.OR", "Oregon", "Oregon"],
    ["US.ME", "Maine", "Maine"],
    ["US.NJ", "New Jersey", "New Jersey"],
    ["US.MA", "Massachusetts", "Massachusetts"],
    ["US.DE", "Delaware", "Delaware"],
    ["GB.ENG", "England", "England"],
    ["CA.08", "Ontario", "Ontario"],
    ["CA.01", "Alberta", "Alberta"],
    ["CA.02", "British Columbia", "British Columbia"],
    ["IN.19", "Karnataka", "Karnataka"],
    ["DE.16", "State of Berlin", "State of Berlin"],
    ["DE.02", "Bavaria", "Bavaria"],
  ],
};

const { locate } = gazetteer(geography);

const labels = (...locations: readonly string[]) =>
  locate(locations).map((place) => place.at(-1));

const SPELLINGS = {
  "Bengaluru, India": [
    "Bangalore",
    "Bengaluru, Karnataka, India",
    "IN - Bangalore",
  ],
  "London, UK": ["London", "London, England, United Kingdom", "UK - London"],
  "Munich, Germany": ["München", "Munich, Bavaria, Germany", "Muenchen, DE"],
  "New York, NY": [
    "NYC",
    "New York",
    "New York City, NY",
    "New York, New York",
  ],
  "San Francisco, CA": [
    "San Francisco",
    "San Francisco, California, United States",
    "SF Bay Area",
    "US-CA-San Francisco",
  ],
  Singapore: ["Singapore", "Singapore, Singapore", "SG - Singapore"],
  "United States": ["United States", "USA", "U.S.", "US"],
} as const;

const Spelled = Schema.Literals(
  Object.entries(SPELLINGS).flatMap(([label, spellings]) =>
    spellings.map((spelling) => `${label}\t${spelling}`)
  )
);

describe("gazetteer", () => {
  it.prop(
    "reads every spelling of a place, however it is dressed, as that one place",
    {
      after: Schema.Literals(["", " HQ", " Office", " (Hybrid)", " - Remote"]),
      before: Schema.Literals(["", "Remote - ", "Hybrid: ", "On-site "]),
      spelled: Spelled,
    },
    ({ after, before, spelled }) => {
      const [label, spelling] = spelled.split("\t");
      expect(labels(`${before}${spelling}${after}`)).toStrictEqual([label]);
    }
  );

  it("places a city under its region, country and continent", () => {
    expect(locate(["Austin, TX"])).toStrictEqual([
      ["North America", "United States", "Texas", "Austin, TX"],
    ]);
  });

  it("lets a qualifier pick between cities of the same name", () => {
    expect(labels("Bastrop, TX")).toStrictEqual(["Bastrop, TX"]);
    expect(labels("Bastrop, LA")).toStrictEqual(["Bastrop, LA"]);
    expect(labels("Rochester, New York")).toStrictEqual(["Rochester, NY"]);
    expect(labels("Toronto, ON")).toStrictEqual(["Toronto, Canada"]);
    expect(labels("Toronto, CA")).toStrictEqual(["Toronto, Canada"]);
  });

  it("weighs a region named twice once", () => {
    expect(
      labels("San Francisco, CA, New York, NY, Portland, OR")
    ).toStrictEqual(["San Francisco, CA", "New York, NY", "Portland, OR"]);
  });

  it("takes a small town only when something says where it is", () => {
    expect(labels("Bastrop")).toStrictEqual([]);
    expect(labels("Starbase, TX")).toStrictEqual(["Starbase, TX"]);
    expect(labels("Evesham, NJ")).toStrictEqual(["Evesham, NJ"]);
    expect(labels("Lowell, MA")).toStrictEqual(["Lowell, MA"]);
    expect(labels("Chariot HQ, CA")).toStrictEqual(["California"]);
  });

  it("splits lists of places, but not on a state code", () => {
    expect(labels("London OR Berlin")).toStrictEqual([
      "London, UK",
      "Berlin, Germany",
    ]);
    expect(labels("Austin / NYC; London")).toStrictEqual([
      "Austin, TX",
      "New York, NY",
      "London, UK",
    ]);
    expect(labels("Canada (AB, BC)")).toStrictEqual([
      "Alberta, Canada",
      "British Columbia, Canada",
    ]);
  });

  it("reads a country code beside its country as that country", () => {
    expect(labels("DE-Germany-Remote")).toStrictEqual(["Germany"]);
    expect(labels("The Netherlands")).toStrictEqual(["Netherlands"]);
    expect(labels("UK", "Remote - United Kingdom")).toStrictEqual([
      "United Kingdom",
    ]);
  });

  it("knows the regions companies hire across", () => {
    expect(labels("EMEA", "Remote, AMER", "NAMER")).toStrictEqual([
      "EMEA",
      "Americas",
      "North America",
    ]);
  });

  it("keeps the most specific of a job's places, once each", () => {
    expect(
      labels("United States", "San Francisco", "SF", "California", "Remote")
    ).toStrictEqual(["San Francisco, CA"]);
  });

  it("reads a city's own name before another city's other name, unless that city is far bigger", () => {
    expect(labels("Waterloo")).toStrictEqual(["Waterloo, Canada"]);
    expect(labels("Roma")).toStrictEqual(["Rome, Italy"]);
    expect(labels("Portland")).toStrictEqual(["Portland, OR"]);
  });

  it("reads past a street address", () => {
    expect(
      labels(
        "UK: Manchester (Landmark, 1 Oxford St)",
        "NZ: Auckland (96 Bay Rd)"
      )
    ).toStrictEqual(["Manchester, UK"]);
  });

  it("drops what names no place", () => {
    expect(labels("Remote", "Anywhere", "Chariot HQ", "")).toStrictEqual([]);
  });

  it("remembers each spelling as the place it most often named", () => {
    const fresh = gazetteer(geography);
    for (const location of [
      "Bangalore",
      "NYC",
      "Starbase, TX",
      "Portland, NY",
      "Portland, OR",
      "Portland, OR",
      "Portland, ME",
    ]) {
      fresh.locate([location]);
    }
    const us = ["North America", "United States"];
    expect(fresh.aliases()).toStrictEqual([
      {
        name: "bangalore",
        place: ["Asia", "India", "Karnataka, India", "Bengaluru, India"],
      },
      { name: "nyc", place: [...us, "New York", "New York, NY"] },
      { name: "starbase", place: [...us, "Texas", "Starbase, TX"] },
      { name: "portland", place: [...us, "Oregon", "Portland, OR"] },
    ]);
  });
});
