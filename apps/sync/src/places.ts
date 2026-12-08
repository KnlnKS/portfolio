import { DEPTH } from "@portfolio/core/places";
import type { Located, Place } from "@portfolio/core/places";
import { searchable } from "@portfolio/core/text";

import type { Geography } from "./geonames.ts";

const LONE_CITY_POPULATION = 10_000;
const EXTRA_PLACE_POPULATION = 100_000;
const NICKNAMED_CITY_POPULATION = 100_000;
const NAMESAKE_CITY_POPULATION = 100_000;
const HOME_WEIGHT = 3;
const DWARFED = 20;
const LONGEST_NAME = 5;

const REGIONS: Readonly<Record<string, readonly string[]>> = {
  Americas: [
    "Americas",
    "AMER",
    "LATAM",
    "Latin America",
    "NAMER",
    "North America",
    "South America",
  ],
  "Asia-Pacific": ["Asia-Pacific", "APAC", "Asia", "Oceania"],
  Europe: ["Europe", "EMEA", "EU", "European Union"],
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
  TR: ["Türkiye"],
  US: ["America", "United States of America"],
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
    "distributed east eastern field flexible friendly global greater headquarters",
    "home hq hub hybrid in international location locations metro midwest mountain",
    "multiple north northeast northern northwest of office offices on",
    "onsite only open opportunity or other pacific position region remote select site",
    "south southeast southern southwest the time to travel various virtual",
    "west western within work worldwide zone zones",
  ]
    .join(" ")
    .split(" ")
);

const PIECES = /[/;|•&]|(?<=[\p{L}),]) (?:or|and) (?=[\p{L}(])/iu;
const WORDS = /[\p{L}\p{N}][\p{L}\p{N}.'’]*|,/gu;
const CODE = /^[A-Z]{2,3}$/u;
const TIME_ZONES = new Set(["CT", "EST", "ET", "MT", "PT"]);
const CAPITALIZED = /^\p{Lu}/u;
const HOUSE_NUMBER = /^\d+$/u;
const STREET = /^(?:ave|avenue|blvd|dr|drive|lane|rd|road|st|street|way)\.?$/iu;

type Kind = keyof typeof DEPTH;

interface Area {
  readonly kind: Kind;
  readonly label: string;
  readonly parent: Area | undefined;
  readonly suffix: string;
  weight: number;
}

interface Reading {
  readonly area: Area;
  readonly favoured: boolean;
  readonly share: number;
}

type How = Omit<Reading, "area">;

const OWN_NAME: How = { favoured: false, share: 1 };
const FAVOURITE: How = { favoured: true, share: 1 };
const OTHER_NAME: How = { favoured: false, share: 1 / 20 };

interface Index {
  readonly codes: Map<string, Reading[]>;
  readonly names: Map<string, Reading[]>;
}

interface Span {
  readonly at: number;
  readonly length: number;
  readonly readings: readonly Reading[];
  readonly zone: boolean;
}

interface Named {
  readonly area: Area;
  readonly at: number;
  readonly certain: boolean;
  readonly place: Place;
  readonly zone: boolean;
}

interface Board {
  readonly countries: ReadonlySet<Area>;
  readonly places: ReadonlySet<Area>;
}

interface Choice {
  readonly area: Area;
  readonly certain: boolean;
  readonly echoed: boolean;
  readonly favoured: boolean;
  readonly span: Span;
  readonly support: number;
  readonly weight: number;
}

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
  how = OWN_NAME
) => {
  const known = index.get(key) ?? [];
  if (key !== "" && !known.some((reading) => reading.area === area)) {
    index.set(key, [...known, { area, ...how }]);
  }
};

const addRegions = ({ names }: Index) => {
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
  { codes, names }: Index,
  countries: Geography["countries"],
  regions: ReadonlyMap<string, Area>
) => {
  const nations = new Map<string, Area>();
  for (const [code, iso3, name, population, continent] of countries) {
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
      const state = makeArea(
        "state",
        american ? name : `${name}, ${country.suffix}`,
        country,
        0,
        american ? short : country.suffix
      );
      states.set(key, state);
      add(names, searchable(name), state);
      add(names, searchable(ascii), state);
      const abbreviation = american ? short : CANADIAN_PROVINCES[key];
      if (abbreviation) {
        add(codes, abbreviation, state, FAVOURITE);
      }
    }
  }
  return states;
};

const addOtherNames = ({ names }: Index, city: Area, others: string) => {
  for (const other of others.split(",")) {
    const key = searchable(other);
    const broad = names.get(key)?.some(({ area }) => area.kind !== "city");
    if (/^[\p{Script=Latin} .'-]{4,}$/u.test(other) && !broad) {
      add(names, key, city, OTHER_NAME);
    }
  }
};

const addCities = (
  index: Index,
  cities: Geography["cities"],
  nations: ReadonlyMap<string, Area>,
  states: ReadonlyMap<string, Area>
) => {
  for (const [given, ascii, others, code, admin, population] of cities) {
    const country = nations.get(code);
    const name = RENAMED[given] ?? given;
    if (country && searchable(name) !== searchable(country.label)) {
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
        add(index.names, searchable(nickname), city, FAVOURITE);
      }
      const namesake =
        population >= NAMESAKE_CITY_POPULATION &&
        index.names.get(searchable(name))?.some(({ area }) => area === state);
      for (const own of [name, given, ascii]) {
        add(
          index.names,
          searchable(own),
          city,
          namesake ? FAVOURITE : OWN_NAME
        );
      }
      if (population >= NICKNAMED_CITY_POPULATION) {
        addOtherNames(index, city, others);
      }
    }
  }
};

const indexOf = ({ cities, countries, regions }: Geography): Index => {
  const index: Index = { codes: new Map(), names: new Map() };
  const nations = addCountries(index, countries, addRegions(index));
  addCities(index, cities, nations, addStates(index, regions, nations));
  return index;
};

const spanAt = (
  { codes, names }: Index,
  words: readonly string[],
  at: number,
  end: number
): Span | undefined => {
  for (let length = Math.min(LONGEST_NAME, end - at); length > 0; length -= 1) {
    const key = searchable(words.slice(at, at + length).join(" "));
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
      return { at, length, readings: [], zone: false };
    }
    const readings = [...(names.get(key) ?? []), ...coded];
    if (readings.length > 0) {
      return { at, length, readings, zone: TIME_ZONES.has(abbreviation) };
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
    if (span && span.readings.length > 0) {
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
  state: Area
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
  const country = countryOf(state);
  const named =
    state.kind === "state" &&
    words[end] === "," &&
    CAPITALIZED.test(first) &&
    !CODE.test(first) &&
    town.every((_, offset) => covered.has(start + offset)) &&
    spans.every(({ readings }) =>
      readings.every(
        ({ area: other }) =>
          other.kind === "city" ||
          (other.kind === "state" && countryOf(other) !== country)
      )
    );
  return named
    ? {
        area: makeArea("city", `${town.join(" ")}, ${state.suffix}`, state, 0),
        spans,
      }
    : undefined;
};

const outranks = (a: Choice, b: Choice) =>
  (a.support - b.support ||
    Number(a.echoed) - Number(b.echoed) ||
    Number(a.favoured) - Number(b.favoured) ||
    a.weight - b.weight) > 0;

const narrowed = ({ readings }: Span, board: Board) => {
  const named = readings.filter(
    ({ area, share }) => share === 1 && board.places.has(area)
  );
  return named.length > 0 && readings.every(({ area }) => area.kind === "city")
    ? named
    : readings;
};

const follows = (words: readonly string[], { at, length }: Span, other: Span) =>
  other.at >= at + length &&
  words
    .slice(at + length, other.at)
    .every((word) => word === "," || NOISE.has(searchable(word)));

const backs = (words: readonly string[], span: Span, other: Span) =>
  follows(words, span, other) &&
  !other.readings.some(
    ({ area, favoured }) => favoured && area.kind === "city"
  );

const best = (
  words: readonly string[],
  open: readonly Span[],
  first: boolean,
  board: Board
) => {
  let top: Choice | undefined;
  for (const span of open) {
    const others = new Set(
      open.flatMap((other) =>
        other === span ? [] : other.readings.map(({ area }) => area)
      )
    );
    const largest = Math.max(
      ...span.readings.map(({ area, share }) =>
        area.kind === "city" ? area.weight * share : 0
      )
    );
    for (const { area, favoured, share } of narrowed(span, board)) {
      const country = countryOf(area);
      const dwarfed =
        area.kind === "city" && area.weight * share * DWARFED <= largest;
      const support = new Set(
        open.flatMap((other) =>
          other === span || (dwarfed && !backs(words, span, other))
            ? []
            : other.readings
                .map(({ area: outer }) => outer)
                .filter(
                  (outer) => outer.kind !== "region" && within(area, outer)
                )
        )
      ).size;
      const echoed = others.has(area);
      const choice: Choice = {
        area,
        certain:
          support > 0 ||
          echoed ||
          favoured ||
          (area.kind !== "city" && span.readings.length === 1),
        echoed,
        favoured,
        span,
        support,
        weight:
          area.weight *
          share *
          (country !== undefined && board.countries.has(country)
            ? HOME_WEIGHT
            : 1),
      };
      const smallest = first
        ? Number(area.kind === "city") * LONE_CITY_POPULATION
        : EXTRA_PLACE_POPULATION;
      const guess =
        choice.support === 0 &&
        !choice.echoed &&
        !choice.favoured &&
        area.weight < smallest &&
        !board.places.has(area);
      if (!guess && (!top || outranks(choice, top))) {
        top = choice;
      }
    }
  }
  return top;
};

const resolvePiece = (index: Index, piece: string, board: Board) => {
  const words = piece.match(WORDS) ?? [];
  const { spans, unknown } = spansOf(index, words);
  const found: Named[] = [];
  let open = spans;
  for (
    let choice = best(words, open, true, board);
    choice;
    choice = best(words, open, false, board)
  ) {
    const { area: chosen, span } = choice;
    const town = townBefore(words, unknown, open, span, chosen);
    const area = town?.area ?? chosen;
    found.push({
      area,
      at: span.at,
      certain: choice.certain || town !== undefined,
      place: pathOf(area),
      zone: span.zone,
    });
    open = open.filter(
      (other) =>
        other !== span &&
        !town?.spans.includes(other) &&
        !other.readings.some(
          ({ area: outer }) => outer === chosen || within(chosen, outer)
        )
    );
  }
  return found.toSorted((a, b) => a.at - b.at);
};

const NOWHERE: Board = { countries: new Set(), places: new Set() };

const locatedBy = (named: readonly Named[]): Located => {
  const unique = [
    ...new Map(named.map((one) => [one.place.join("\n"), one])).values(),
  ];
  return {
    places: unique
      .filter(({ area }) => !unique.some((other) => within(other.area, area)))
      .map(({ place }) => place),
  };
};

export const gazetteer = (geography: Geography) => {
  const index = indexOf(geography);
  const reader = (board: Board) => {
    const resolved = new Map<string, readonly Named[]>();
    const placesIn = (location: string) => {
      const named = location
        .split(PIECES)
        .flatMap((piece) => resolvePiece(index, piece, board));
      return named.length > 1 ? named.filter(({ zone }) => !zone) : named;
    };
    return (location: string) => {
      const known = resolved.get(location) ?? placesIn(location);
      resolved.set(location, known);
      return known;
    };
  };
  const alone = reader(NOWHERE);
  return (postings: readonly (readonly string[])[]) => {
    const certain = postings
      .flat()
      .flatMap((location) => alone(location))
      .filter((named) => named.certain);
    const places = new Set(certain.map(({ area }) => area));
    const countries = new Set(
      certain
        .map(({ area }) => countryOf(area))
        .filter((country) => country !== undefined)
    );
    const read = reader({ countries, places });
    return (locations: readonly string[]) =>
      locatedBy(locations.flatMap((location) => read(location)));
  };
};
