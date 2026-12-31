import { DEPTH } from "@portfolio/core/places";
import type { Place } from "@portfolio/core/places";
import { searchable } from "@portfolio/core/text";

import type { Geography } from "./geonames.ts";

const NICKNAMED_CITY_POPULATION = 100_000;
const NAMESAKE_CITY_POPULATION = 100_000;
const OTHER_NAME_SHARE = 1 / 20;

const REGIONS: Readonly<Record<string, readonly string[]>> = {
  Americas: [
    "Americas",
    "AMER",
    "LATAM",
    "América Latina",
    "Latin America",
    "NAMER",
    "North America",
    "South America",
  ],
  "Asia-Pacific": [
    "Asia-Pacific",
    "ANZ",
    "APAC",
    "APJ",
    "ASEAN",
    "Asia",
    "Oceania",
    "South East Asia",
    "Southeast Asia",
  ],
  Europe: [
    "Europe",
    "Benelux",
    "DACH",
    "EMEA",
    "EU",
    "European Union",
    "Nordics",
  ],
  "Middle East & Africa": [
    "Middle East & Africa",
    "Africa",
    "MENA",
    "Middle East",
  ],
};

const CONTINENT_REGIONS: Readonly<Record<string, string>> = {
  AF: "Middle East & Africa",
  AS: "Asia-Pacific",
  EU: "Europe",
  NA: "Americas",
  OC: "Asia-Pacific",
  SA: "Americas",
};

const MIDDLE_EAST = new Set(
  "AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE".split(" ")
);

const COUNTRY_LABELS: Readonly<Record<string, string>> = {
  NL: "Netherlands",
};

const COUNTRY_SHORT_NAMES: Readonly<Record<string, string>> = {
  GB: "UK",
};

const COUNTRY_NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  AE: ["UAE"],
  BA: ["Bosnia"],
  BR: ["Brasil"],
  CZ: ["Czech Republic"],
  GB: ["Britain", "Great Britain", "UK"],
  KR: ["Korea"],
  NL: ["Holland"],
  SA: ["KSA"],
  TR: ["Türkiye"],
  US: [
    "America",
    "East Coast",
    "TOLA",
    "United States of America",
    "West Coast",
  ],
};

const STATE_NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  "PH.NCR": ["Metro Manila", "NCR"],
};

const STATE_CODES: Readonly<Record<string, string>> = {
  "AU.01": "ACT",
  "AU.02": "NSW",
  "AU.03": "NT",
  "AU.04": "QLD",
  "AU.05": "SA",
  "AU.06": "TAS",
  "AU.07": "VIC",
  "AU.08": "WA",
  "CA.01": "AB",
  "CA.02": "BC",
  "CA.03": "MB",
  "CA.04": "NB",
  "CA.05": "NL",
  "CA.07": "NS",
  "CA.08": "ON",
  "CA.09": "PE",
  "CA.10": "QC",
  "CA.11": "SK",
  "CA.12": "YT",
  "CA.13": "NT",
  "CA.14": "NU",
};

const A_COUNTRY_BEFORE_A_PROVINCE = new Set(["CA.05", "CA.09", "CA.11"]);

const RENAMED: Readonly<Record<string, string>> = {
  "New York City": "New York",
};

const CITY_NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  "Bengaluru, India": ["BLR"],
  "Durham, NC": ["DUR"],
  "Kochi, India": ["Kochi"],
  "New York, NY": ["Manhattan", "New York", "NYC"],
  "Pune, India": ["PUN"],
  "San Jose, CA": ["San Jose"],
  "San Francisco, CA": [
    "Bay Area",
    "San Francisco Bay Area",
    "SF",
    "SF Bay Area",
    "Silicon Valley",
  ],
  "St. Louis, MO": ["Saint Louis"],
  "Tel Aviv, Israel": ["TLV"],
};

type Kind = keyof typeof DEPTH;

export interface Area {
  readonly kind: Kind;
  readonly label: string;
  readonly parent: Area | undefined;
  readonly suffix: string;
  weight: number;
}

export interface Reading {
  readonly area: Area;
  readonly name: "favourite" | "other" | "own";
}

export interface Gazetteer {
  readonly cityStates: Set<Area>;
  readonly codes: Map<string, Reading[]>;
  readonly currencies: Map<Area, string>;
  readonly names: Map<string, Reading[]>;
  readonly northAmerica: readonly Area[];
}

export const weighed = ({ area, name }: Reading) =>
  area.weight * (name === "other" ? OTHER_NAME_SHARE : 1);

export const makeArea = (
  kind: Kind,
  label: string,
  parent: Area | undefined,
  weight: number,
  suffix = label
): Area => ({ kind, label, parent, suffix, weight });

export const within = (area: Area, outer: Area) => {
  for (let at = area.parent; at; at = at.parent) {
    if (at === outer) {
      return true;
    }
  }
  return false;
};

export const countryOf = (area: Area): Area | undefined =>
  area.kind === "country" ? area : area.parent && countryOf(area.parent);

export const countryCoded = ({ codes }: Gazetteer, code: string) =>
  codes.get(code)?.find(({ area }) => area.kind === "country")?.area;

export const pathOf = (area: Area): Place => {
  const path = Array.from({ length: DEPTH[area.kind] + 1 }, () => "");
  for (let at: Area | undefined = area; at; at = at.parent) {
    path[DEPTH[at.kind]] = at.label;
  }
  return path;
};

const add = (
  index: Map<string, Reading[]>,
  key: string,
  area: Area,
  name: Reading["name"] = "own"
) => {
  const known = index.get(key) ?? [];
  if (key !== "" && !known.some((reading) => reading.area === area)) {
    index.set(key, [...known, { area, name }]);
  }
};

const addRegions = ({ names }: Gazetteer) => {
  const regions = new Map<string, Area>();
  for (const [label, nicknames] of Object.entries(REGIONS)) {
    const region = makeArea(
      "region",
      label,
      undefined,
      Number.MAX_SAFE_INTEGER
    );
    regions.set(label, region);
    for (const nickname of nicknames) {
      add(names, searchable(nickname), region);
    }
  }
  return regions;
};

const addCountries = (
  { codes, currencies, names }: Gazetteer,
  countries: Geography["countries"],
  regions: ReadonlyMap<string, Area>
) => {
  const nations = new Map<string, Area>();
  for (const [code, iso3, name, population, continent, currency] of countries) {
    const label = COUNTRY_LABELS[code] ?? name;
    const country = makeArea(
      "country",
      label,
      regions.get(
        MIDDLE_EAST.has(code)
          ? "Middle East & Africa"
          : (CONTINENT_REGIONS[continent] ?? "")
      ),
      population,
      COUNTRY_SHORT_NAMES[code] ?? label
    );
    nations.set(code, country);
    currencies.set(country, currency);
    for (const nickname of [
      name,
      country.label,
      ...(COUNTRY_NICKNAMES[code] ?? []),
    ]) {
      add(names, searchable(nickname), country);
    }
    add(codes, code, country);
    add(codes, iso3, country);
  }
  return nations;
};

const addStates = (
  { codes, names }: Gazetteer,
  regions: Geography["regions"],
  nations: ReadonlyMap<string, Area>
) => {
  const states = new Map<string, Area>();
  for (const [key, name, ascii] of regions) {
    const [code = "", short = ""] = key.split(".");
    const country = nations.get(code);
    if (country) {
      const american = code === "US";
      const state = makeArea(
        "state",
        american ? name : `${name}, ${country.suffix}`,
        country,
        0,
        american ? short : country.suffix
      );
      states.set(key, state);
      add(names, searchable(name), state);
      for (const nickname of [ascii, ...(STATE_NICKNAMES[key] ?? [])]) {
        add(names, searchable(nickname), state);
      }
      const abbreviation = american ? short : STATE_CODES[key];
      if (abbreviation) {
        const first = code !== "AU" && !A_COUNTRY_BEFORE_A_PROVINCE.has(key);
        add(codes, abbreviation, state, first ? "favourite" : "own");
      }
    }
  }
  return states;
};

const addOtherNames = ({ names }: Gazetteer, city: Area, others: string) => {
  for (const other of others.split(",")) {
    const key = searchable(other);
    const broad = names.get(key)?.some(({ area }) => area.kind !== "city");
    if (/^[\p{Script=Latin} .'-]{4,}$/u.test(other) && !broad) {
      add(names, key, city, "other");
    }
  }
};

const addCities = (
  index: Gazetteer,
  cities: Geography["cities"],
  nations: ReadonlyMap<string, Area>,
  states: ReadonlyMap<string, Area>
) => {
  for (const [given, ascii, others, code, admin, population] of cities) {
    const country = nations.get(code);
    const name = RENAMED[given] ?? given;
    if (country && searchable(name) === searchable(country.label)) {
      index.cityStates.add(country);
    } else if (country) {
      const state = states.get(`${code}.${admin}`);
      const parent = state ?? country;
      const city = makeArea(
        "city",
        `${name}, ${parent.suffix}`,
        parent,
        population
      );
      if (state) {
        state.weight += population;
      }
      for (const nickname of CITY_NICKNAMES[city.label] ?? []) {
        add(index.names, searchable(nickname), city, "favourite");
      }
      const namesake =
        population >= NAMESAKE_CITY_POPULATION &&
        index.names.get(searchable(name))?.some(({ area }) => area === state);
      for (const own of [name, given, ascii]) {
        add(index.names, searchable(own), city, namesake ? "favourite" : "own");
      }
      if (population >= NICKNAMED_CITY_POPULATION) {
        addOtherNames(index, city, others);
      }
    }
  }
};

export const gazetteer = ({
  cities,
  countries,
  regions,
}: Geography): Gazetteer => {
  const index = {
    cityStates: new Set<Area>(),
    codes: new Map<string, Reading[]>(),
    currencies: new Map<Area, string>(),
    names: new Map<string, Reading[]>(),
    northAmerica: [],
  };
  const nations = addCountries(index, countries, addRegions(index));
  addCities(index, cities, nations, addStates(index, regions, nations));
  return {
    ...index,
    northAmerica: ["US", "CA"].flatMap((code) => nations.get(code) ?? []),
  };
};
