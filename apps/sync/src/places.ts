import type { Alias, Place } from "@portfolio/core/jobs";

import type { Geography } from "./geonames.ts";

const LONE_CITY_POPULATION = 10_000;
const EXTRA_PLACE_POPULATION = 100_000;
const NICKNAMED_CITY_POPULATION = 100_000;
const LONGEST_NAME = 5;
const ALTERNATE_NAME_SHARE = 1 / 20;

const CONTINENTS: Readonly<Record<string, string>> = {
  AF: "Africa",
  AN: "Antarctica",
  AS: "Asia",
  EU: "Europe",
  NA: "North America",
  OC: "Oceania",
  SA: "South America",
};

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
  TR: ["Türkiye"],
  US: ["America", "United States of America"],
};

const BLOCS: Readonly<Record<string, readonly string[]>> = {
  APAC: ["APAC", "Asia Pacific"],
  Americas: ["Americas", "AMER"],
  EMEA: ["EMEA"],
  LATAM: ["LATAM", "Latin America"],
};

const CONTINENT_NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  NA: ["NAMER"],
};

const CANADIAN_PROVINCES: Readonly<Record<string, string>> = {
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

const RENAMED: Readonly<Record<string, string>> = {
  "New York City": "New York",
};

const CITY_NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  "New York, NY": ["Manhattan", "New York", "NYC"],
  "San Francisco, CA": [
    "Bay Area",
    "San Francisco Bay Area",
    "SF",
    "SF Bay Area",
    "Silicon Valley",
  ],
};

const NOISE = new Set(
  [
    "all and any anywhere area avenue ave based bay blvd boulevard campus",
    "central coast commonwealth drive floor level rd road street suite",
    "distributed east eastern field flexible global greater headquarters",
    "home hq hub hybrid in international location locations metro midwest mountain",
    "multiple north northeast northern northwest of office offices on",
    "onsite only open or other pacific position region remote select site",
    "south southeast southern southwest the time to travel various virtual",
    "west western within work worldwide zone zones",
  ]
    .join(" ")
    .split(" ")
);

const PIECES = /[/;|•&]|(?<=[\p{L}),]) (?:or|and) (?=[\p{L}(])/iu;
const WORDS = /[\p{L}\p{N}][\p{L}\p{N}.'’]*|,/gu;
const CODE = /^[A-Z]{2,3}$/u;
const CAPITALIZED = /^\p{Lu}/u;
const HOUSE_NUMBER = /^\d+$/u;
const STREET = /^(?:ave|avenue|blvd|dr|drive|lane|rd|road|st|street|way)\.?$/iu;

type Kind = "city" | "region" | "country" | "bloc";

interface Area {
  readonly kind: Kind;
  readonly label: string;
  readonly parent: Area | undefined;
  readonly suffix: string;
  weight: number;
}

interface Index {
  readonly alternates: Map<string, Area[]>;
  readonly codes: Map<string, Area[]>;
  readonly favourites: Map<string, Area>;
  readonly names: Map<string, Area[]>;
}

interface Span {
  readonly alternates: readonly Area[];
  readonly areas: readonly Area[];
  readonly at: number;
  readonly favourite: Area | undefined;
  readonly length: number;
}

interface Spelled {
  readonly area: Area;
  readonly at: number;
  readonly spelling: string;
}

interface Choice {
  readonly area: Area;
  readonly echoed: boolean;
  readonly favoured: boolean;
  readonly span: Span;
  readonly support: number;
  readonly weight: number;
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[.'’]/gu, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const makeArea = (
  kind: Kind,
  label: string,
  parent: Area | undefined,
  weight: number,
  suffix = label
): Area => ({ kind, label, parent, suffix, weight });

const within = (area: Area, outer: Area) => {
  for (let at = area.parent; at; at = at.parent) {
    if (at === outer) {
      return true;
    }
  }
  return false;
};

const countryOf = (area: Area): Area | undefined =>
  area.kind === "country" ? area : area.parent && countryOf(area.parent);

const pathOf = (area: Area): Place => {
  const path: string[] = [];
  for (let at: Area | undefined = area; at; at = at.parent) {
    path.unshift(at.label);
  }
  return path;
};

const add = (index: Map<string, Area[]>, key: string, area: Area) => {
  const known = index.get(key) ?? [];
  if (key !== "" && !known.includes(area)) {
    index.set(key, [...known, area]);
  }
};

const addBlocs = ({ names }: Index) => {
  const continents = new Map<string, Area>();
  for (const [code, name] of Object.entries(CONTINENTS)) {
    const continent = makeArea(
      "bloc",
      name,
      undefined,
      Number.MAX_SAFE_INTEGER
    );
    continents.set(code, continent);
    for (const nickname of [name, ...(CONTINENT_NICKNAMES[code] ?? [])]) {
      add(names, fold(nickname), continent);
    }
  }
  for (const [label, nicknames] of Object.entries(BLOCS)) {
    const bloc = makeArea("bloc", label, undefined, Number.MAX_SAFE_INTEGER);
    for (const nickname of nicknames) {
      add(names, fold(nickname), bloc);
    }
  }
  return continents;
};

const addCountries = (
  { codes, names }: Index,
  countries: Geography["countries"],
  continents: ReadonlyMap<string, Area>
) => {
  const nations = new Map<string, Area>();
  for (const [code, iso3, name, population, continent] of countries) {
    const label = COUNTRY_LABELS[code] ?? name;
    const country = makeArea(
      "country",
      label,
      continents.get(continent),
      population,
      COUNTRY_SHORT_NAMES[code] ?? label
    );
    nations.set(code, country);
    for (const nickname of [
      name,
      country.label,
      ...(COUNTRY_NICKNAMES[code] ?? []),
    ]) {
      add(names, fold(nickname), country);
    }
    add(codes, code, country);
    add(codes, iso3, country);
  }
  return nations;
};

const addRegions = (
  { codes, names }: Index,
  regions: Geography["regions"],
  nations: ReadonlyMap<string, Area>
) => {
  const states = new Map<string, Area>();
  for (const [key, name, ascii] of regions) {
    const [code = "", short = ""] = key.split(".");
    const country = nations.get(code);
    if (country) {
      const american = code === "US";
      const region = makeArea(
        "region",
        american ? name : `${name}, ${country.suffix}`,
        country,
        0,
        american ? short : country.suffix
      );
      states.set(key, region);
      add(names, fold(name), region);
      add(names, fold(ascii), region);
      const abbreviation = american ? short : CANADIAN_PROVINCES[key];
      if (abbreviation) {
        add(codes, abbreviation, region);
      }
    }
  }
  return states;
};

const addNicknames = (
  { alternates, names }: Index,
  city: Area,
  nicknames: string
) => {
  for (const nickname of nicknames.split(",")) {
    const key = fold(nickname);
    const known = names.get(key) ?? [];
    const broad = known.some(({ kind }) => kind !== "city");
    if (
      /^[\p{Script=Latin} .'-]{4,}$/u.test(nickname) &&
      !broad &&
      !known.includes(city)
    ) {
      add(names, key, city);
      add(alternates, key, city);
    }
  }
};

const addCities = (
  index: Index,
  cities: Geography["cities"],
  nations: ReadonlyMap<string, Area>,
  states: ReadonlyMap<string, Area>
) => {
  for (const [given, ascii, nicknames, code, state, population] of cities) {
    const country = nations.get(code);
    const name = RENAMED[given] ?? given;
    if (country && fold(name) !== fold(country.label)) {
      const region = states.get(`${code}.${state}`);
      const parent = region ?? country;
      const city = makeArea(
        "city",
        `${name}, ${parent.suffix}`,
        parent,
        population
      );
      if (region) {
        region.weight += population;
      }
      for (const nickname of [name, given, ascii]) {
        add(index.names, fold(nickname), city);
      }
      if (population >= NICKNAMED_CITY_POPULATION) {
        addNicknames(index, city, nicknames);
      }
      for (const nickname of CITY_NICKNAMES[city.label] ?? []) {
        index.favourites.set(fold(nickname), city);
        add(index.names, fold(nickname), city);
      }
    }
  }
};

const indexOf = ({ cities, countries, regions }: Geography): Index => {
  const index: Index = {
    alternates: new Map(),
    codes: new Map(),
    favourites: new Map(),
    names: new Map(),
  };
  const nations = addCountries(index, countries, addBlocs(index));
  addCities(index, cities, nations, addRegions(index, regions, nations));
  return index;
};

const spanAt = (
  { alternates, codes, favourites, names }: Index,
  words: readonly string[],
  at: number,
  end: number
): Span | undefined => {
  for (let length = Math.min(LONGEST_NAME, end - at); length > 0; length -= 1) {
    const key = fold(words.slice(at, at + length).join(" "));
    const abbreviation = (words[at] ?? "").replaceAll(".", "");
    const coded =
      (length === 1 && CODE.test(abbreviation)
        ? codes.get(abbreviation)
        : undefined) ?? [];
    const noise = length === 1 && NOISE.has(key) && coded.length === 0;
    const street =
      HOUSE_NUMBER.test(words[at - 1] ?? "") &&
      STREET.test(words[at + length] ?? "");
    if (noise || street) {
      return { alternates: [], areas: [], at, favourite: undefined, length };
    }
    const areas = [...(names.get(key) ?? []), ...coded];
    if (areas.length > 0) {
      return {
        alternates: alternates.get(key) ?? [],
        areas,
        at,
        favourite:
          favourites.get(key) ?? coded.find(({ kind }) => kind === "region"),
        length,
      };
    }
  }
  return undefined;
};

const spansOf = (index: Index, words: readonly string[]) => {
  const spans: Span[] = [];
  const unknown = new Set<number>();
  for (let at = 0; at < words.length;) {
    const comma = words.indexOf(",", at);
    const span = spanAt(index, words, at, comma === -1 ? words.length : comma);
    if (span && span.areas.length > 0) {
      spans.push(span);
    } else if (!span && words[at] !== ",") {
      unknown.add(at);
    }
    at += span?.length ?? 1;
  }
  return { spans, unknown };
};

const townBefore = (
  words: readonly string[],
  unknown: ReadonlySet<number>,
  open: readonly Span[],
  { at: after }: Span,
  region: Area
) => {
  const start = words.lastIndexOf(",", after - 2) + 1;
  const end = after - 1;
  const spans = open.filter(({ at }) => at >= start && at < end);
  const covered = new Set(unknown);
  for (const { at, length } of spans) {
    for (let offset = 0; offset < length; offset += 1) {
      covered.add(at + offset);
    }
  }
  const town = words.slice(start, end);
  const first = town[0] ?? "";
  const country = countryOf(region);
  const named =
    region.kind === "region" &&
    words[end] === "," &&
    CAPITALIZED.test(first) &&
    !CODE.test(first) &&
    town.every((_, offset) => covered.has(start + offset)) &&
    spans.every(({ areas }) =>
      areas.every(
        (other) =>
          other.kind === "city" ||
          (other.kind === "region" && countryOf(other) !== country)
      )
    );
  return named
    ? {
        area: makeArea(
          "city",
          `${town.join(" ")}, ${region.suffix}`,
          region,
          0
        ),
        spans,
        spelling: town.join(" "),
      }
    : undefined;
};

const outranks = (a: Choice, b: Choice) =>
  (a.support - b.support ||
    Number(a.echoed) - Number(b.echoed) ||
    Number(a.favoured) - Number(b.favoured) ||
    a.weight - b.weight) > 0;

const best = (open: readonly Span[], first: boolean) => {
  let top: Choice | undefined;
  for (const span of open) {
    const others = open.filter((other) => other !== span);
    for (const area of span.areas) {
      const choice: Choice = {
        area,
        echoed: others.some(({ areas }) => areas.includes(area)),
        favoured: span.favourite === area,
        span,
        support: new Set(
          others.flatMap(({ areas }) =>
            areas.filter((outer) => within(area, outer))
          )
        ).size,
        weight: span.alternates.includes(area)
          ? area.weight * ALTERNATE_NAME_SHARE
          : area.weight,
      };
      const smallest = first
        ? Number(area.kind === "city") * LONE_CITY_POPULATION
        : EXTRA_PLACE_POPULATION;
      const guess =
        choice.support === 0 &&
        !choice.echoed &&
        !choice.favoured &&
        area.weight < smallest;
      if (!guess && (!top || outranks(choice, top))) {
        top = choice;
      }
    }
  }
  return top;
};

const resolvePiece = (index: Index, piece: string) => {
  const words = piece.match(WORDS) ?? [];
  const { spans, unknown } = spansOf(index, words);
  const found: Spelled[] = [];
  let open = spans;
  for (let choice = best(open, true); choice; choice = best(open, false)) {
    const { area: chosen, span } = choice;
    const town = townBefore(words, unknown, open, span, chosen);
    found.push({
      area: town?.area ?? chosen,
      at: span.at,
      spelling:
        town?.spelling ?? words.slice(span.at, span.at + span.length).join(" "),
    });
    open = open.filter(
      (other) =>
        other !== span &&
        !town?.spans.includes(other) &&
        !other.areas.some((outer) => outer === chosen || within(chosen, outer))
    );
  }
  return found.toSorted((a, b) => a.at - b.at);
};

const innermost = (areas: readonly Area[]) =>
  areas.filter((area) => !areas.some((other) => within(other, area)));

const commonest = (counts: ReadonlyMap<string, number>) => {
  let top = "";
  for (const [path, count] of counts) {
    if (count > (counts.get(top) ?? 0)) {
      top = path;
    }
  }
  return top.split("\n");
};

export const gazetteer = (geography: Geography) => {
  const index = indexOf(geography);
  const resolved = new Map<string, readonly Spelled[]>();
  const spellings = new Map<string, Map<string, number>>();
  const resolve = (location: string) => {
    const known =
      resolved.get(location) ??
      location.split(PIECES).flatMap((piece) => resolvePiece(index, piece));
    resolved.set(location, known);
    return known;
  };
  const locate = (locations: readonly string[]): readonly Place[] => {
    const named = locations.flatMap(resolve);
    const unique = new Map<string, Area>();
    for (const { area, spelling } of named) {
      const path = pathOf(area).join("\n");
      const name = fold(spelling);
      const counts = spellings.get(name) ?? new Map<string, number>();
      spellings.set(name, counts.set(path, (counts.get(path) ?? 0) + 1));
      unique.set(path, area);
    }
    return innermost([...unique.values()]).map(pathOf);
  };
  const aliases = (): readonly Alias[] =>
    [...spellings].map(([name, counts]) => ({
      name,
      place: commonest(counts),
    }));
  return { aliases, locate };
};
