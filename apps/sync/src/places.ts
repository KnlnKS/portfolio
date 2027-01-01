import type { Place } from "@portfolio/core/places";
import { searchable } from "@portfolio/core/text";
import { classifyWorkplace } from "@portfolio/core/workplace";

import type { Location } from "./ats/connector.ts";
import {
  countryCoded,
  countryOf,
  gazetteer,
  makeArea,
  pathOf,
  weighed,
  within,
} from "./gazetteer.ts";
import type { Area, Gazetteer, Reading } from "./gazetteer.ts";
import type { Geography } from "./geonames.ts";

const LONE_CITY_POPULATION = 10_000;
const EXTRA_PLACE_POPULATION = 100_000;
const OBSCURE_CODE_WEIGHT = 0.01;
const HOME_WEIGHT = 3;
const NAMED_ELSEWHERE_WEIGHT = 3;
const FEWEST_NAMINGS_ELSEWHERE = 10;
const DWARFED = 20;
const LONGEST_NAME = 5;
const FEWEST_COUNTRIES_IN_A_LIST = 3;

const NOISE = new Set(
  [
    "across all and any anywhere area avenue ave based bay bei blvd boulevard campus",
    "central coast commonwealth continental drive floor level rd road street suite",
    "distributed east eastern field first flexible friendly global greater headquarters",
    "home hq hub hybrid in international location locations metro metroplex metropolitan midwest mountain",
    "multiple national nationwide north northeast northern northwest of office offices on",
    "onsite only open opportunity or other pacific position region remote select site",
    "south southeast southern southwest the time to travel various virtual",
    "west western with within work worldwide zone zones",
  ]
    .join(" ")
    .split(" ")
);

const NAMES_NO_PLACE = new Set(["center", "centre", "lakes", "model", "perm"]);
const SITES = new Set(["campus", "headquarters", "hq", "office", "offices"]);

const SUBDIVIDED =
  /([^/;|•]+?)\s*\/\s*(\p{Lu}{2,4})\s*\/\s*([^/;|•]*[^/;|•\s])/gu;
const CODE_BEFORE_DOT = /(?<=(?<!\p{L})\p{Lu}{2,3})\.(?=\p{Lu})/gu;
const STATE_FIRST = /^(\p{Lu}{2})(?:\s*[-–]\s*|,\s*)(\p{L}[^,;|/&]*)$/u;
const SHARED_STATE =
  /^([\p{L} .'-]+) (?:& ([\p{L} .'-]+)|\(([^()]+)\)), ([A-Z]{2})\b/u;
const BUSINESS =
  /^\d+-[A-Z]-[^:]+ (?:consulting|services|management|operations):\s*|^.*?\boral (?:and facial )?surgery(?: of [^-]*)?(?:\s+-\s*|$)/iu;
const NORTH_AMERICA = /\b(?:north america|n?amer)\b/iu;
const REMOTE_RUN_ON = /\bREMOTE(?=\p{Lu}{2,3}\b)/gu;
const SAYS_NO_PLACE = /\bEST\b|\b[Ee]xc(?:ept|luding)\b[^)]*/gu;
const EVERYWHERE =
  /\b(?:any|anywhere|global(?:ly)?|international|worldwide)\b/iu;
const PIECES = /[/;|•&]|(?<=[\p{L}),]) (?:or|and) (?=[\p{L}(])/iu;
const WORDS = /[\p{L}\p{N}][\p{L}\p{N}.'’]*|,/gu;
const RUNS_ON = /[\p{L}\p{N}.'’]\s+$/u;
const CODE = /^[A-Z]{2,3}$/u;
const PLAIN_CODES = new Set(["GB", "UAE", "UK", "US", "USA"]);
const TIME_ZONES = new Set(["CT", "ET", "MT", "PT"]);
const CAPITALIZED = /^\p{Lu}/u;
const HOUSE_NUMBER = /^\d+$/u;
const STREET =
  /^(?:ave|avenue|blvd|dr|drive|lane|plaza|rd|road|st|street|way)\.?$/iu;

interface Phrase {
  readonly runsOn: readonly boolean[];
  readonly words: readonly string[];
}

interface Span {
  readonly kind: "place";
  readonly at: number;
  readonly code: boolean;
  readonly length: number;
  readonly part: boolean;
  readonly readings: readonly Reading[];
  readonly zone: boolean;
}

interface Noise {
  readonly kind: "noise";
  readonly length: number;
}

interface Resolved {
  readonly area: Area;
  readonly certain: boolean;
  readonly given?: true;
  readonly site?: boolean;
}

interface Named extends Resolved {
  readonly span: Span;
}

interface Board {
  readonly countries: ReadonlySet<Area>;
  readonly elsewhere: ReadonlyMap<Area, number>;
  readonly places: ReadonlySet<Area>;
}

interface Choice {
  readonly area: Area;
  readonly certain: boolean;
  readonly echoed: boolean;
  readonly favoured: boolean;
  readonly inState: boolean;
  readonly span: Span;
  readonly support: number;
  readonly weight: number;
}

const phraseOf = (text: string): Phrase => {
  const tokens = [...text.matchAll(WORDS)];
  return {
    runsOn: tokens.map(
      ({ 0: word, index }) =>
        word !== "," && RUNS_ON.test(text.slice(Math.max(0, index - 3), index))
    ),
    words: tokens.map(([word]) => word),
  };
};

const isNoise = (word = "") => NOISE.has(searchable(word));

const isStreet = ({ runsOn, words }: Phrase, at: number, length: number) =>
  STREET.test(words[at + length] ?? "") &&
  runsOn.slice(at + 1, at + length + 1).every(Boolean) &&
  !words.slice(at, at + length).some((word) => HOUSE_NUMBER.test(word)) &&
  (HOUSE_NUMBER.test(words[at - 1] ?? "") || !runsOn[at + length + 1]);

const isPart = ({ runsOn, words }: Phrase, at: number, length: number) =>
  (runsOn[at] === true && !isNoise(words[at - 1])) ||
  (runsOn[at + length] === true && !isNoise(words[at + length]));

const spanAt = (
  { codes, names }: Gazetteer,
  phrase: Phrase,
  at: number,
  end: number
): Span | Noise | undefined => {
  const { words } = phrase;
  for (let length = Math.min(LONGEST_NAME, end - at); length > 0; length -= 1) {
    const key = searchable(words.slice(at, at + length).join(" "));
    const abbreviation = (words[at] ?? "").replaceAll(".", "");
    const coded =
      (length === 1 && CODE.test(abbreviation)
        ? codes.get(abbreviation)
        : undefined) ?? [];
    const noise = length === 1 && NOISE.has(key) && coded.length === 0;
    if (noise || isStreet(phrase, at, length)) {
      return { kind: "noise", length };
    }
    if (length === 1 && NAMES_NO_PLACE.has(key)) {
      return undefined;
    }
    const readings = [...(names.get(key) ?? []), ...coded];
    if (readings.length > 0) {
      return {
        at,
        code: coded.length > 0 && !PLAIN_CODES.has(abbreviation),
        kind: "place",
        length,
        part: isPart(phrase, at, length),
        readings,
        zone: TIME_ZONES.has(abbreviation),
      };
    }
  }
  return undefined;
};

const spansOf = (index: Gazetteer, phrase: Phrase) => {
  const { words } = phrase;
  const spans: Span[] = [];
  const unknown = new Set<number>();
  for (let at = 0; at < words.length;) {
    const comma = words.indexOf(",", at);
    const read = spanAt(index, phrase, at, comma === -1 ? words.length : comma);
    if (read?.kind === "place") {
      spans.push(read);
    } else if (read === undefined && words[at] !== ",") {
      unknown.add(at);
    }
    at += read?.length ?? 1;
  }
  return { spans, unknown };
};

const wordsOf = ({ at, length }: Span) =>
  Array.from({ length }, (_, offset) => at + offset);

const townBefore = (
  words: readonly string[],
  unknown: ReadonlySet<number>,
  open: readonly Span[],
  { at: after }: Span,
  state: Area
) => {
  const country = countryOf(state);
  const opening = words.lastIndexOf(",", after - 2) + 1;
  const itsCountry = open.find(
    ({ at, readings }) =>
      at === opening && readings.some(({ area }) => area === country)
  );
  const start = opening + (itsCountry?.length ?? 0);
  const end = after - 1;
  const spans = open.filter(({ at }) => at >= start && at < end);
  const covered = new Set(unknown);
  for (const at of spans.flatMap(wordsOf)) {
    covered.add(at);
  }
  const town = words.slice(start, end);
  const first = town[0] ?? "";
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
  const [whole] = spans;
  const known =
    spans.length === 1 && whole?.length === town.length
      ? whole.readings.find(({ area }) => area.parent === state)?.area
      : undefined;
  return named
    ? {
        area:
          known ??
          makeArea("city", `${town.join(" ")}, ${state.suffix}`, state, 0),
        spans,
      }
    : undefined;
};

const outranks = (a: Choice, b: Choice) =>
  (a.support - b.support ||
    Number(a.inState) - Number(b.inState) ||
    Number(a.echoed) - Number(b.echoed) ||
    Number(a.favoured) - Number(b.favoured) ||
    a.weight - b.weight) > 0;

const narrowed = ({ readings }: Span, board: Board) => {
  const named = readings.filter(
    ({ area, name }) => name !== "other" && board.places.has(area)
  );
  return named.length > 0 && readings.every(({ area }) => area.kind === "city")
    ? named
    : readings;
};

const follows = (words: readonly string[], { at, length }: Span, other: Span) =>
  other.at >= at + length &&
  words
    .slice(at + length, other.at)
    .every((word) => word === "," || isNoise(word));

const backs = (words: readonly string[], span: Span, other: Span) =>
  follows(words, span, other) &&
  !other.readings.some(
    ({ area, name }) => name === "favourite" && area.kind === "city"
  );

const isObscureCode = ({ code }: Span, { name }: Reading) =>
  code && name !== "favourite";

const smallestAlone = (span: Span, reading: Reading) => {
  if (span.part && isObscureCode(span, reading)) {
    return Infinity;
  }
  return reading.area.kind === "city" ? LONE_CITY_POPULATION : 0;
};
const smallestExtra = (span: Span, reading: Reading) =>
  isObscureCode(span, reading) ? Infinity : EXTRA_PLACE_POPULATION;

const liesBy = (area: Area, address: Area) => {
  const home = (address.kind === "city" && address.parent) || address;
  return within(area, home) || within(address, area);
};

const enclosing = (area: Area, spans: readonly Span[]) =>
  new Set(
    spans.flatMap(({ readings }) =>
      readings
        .map(({ area: outer }) => outer)
        .filter((outer) => outer.kind !== "region" && within(area, outer))
    )
  ).size;

const dwarfedIn = ({ readings }: Span) => {
  const largest = Math.max(
    ...readings.map((reading) =>
      reading.area.kind === "city" ? weighed(reading) : 0
    )
  );
  return (reading: Reading) =>
    reading.area.kind === "city" && weighed(reading) * DWARFED <= largest;
};

const addressed = (
  spans: readonly Span[],
  address: readonly Area[]
): readonly Span[] =>
  spans.map((span) => {
    const dwarfed = dwarfedIn(span);
    const near = span.readings.filter(
      (reading) =>
        address.includes(reading.area) ||
        (!dwarfed(reading) && address.some((at) => liesBy(reading.area, at)))
    );
    if (near.length === 0) {
      return span;
    }
    const rest = spans.filter((other) => other !== span);
    const most = Math.max(
      ...span.readings.map(({ area }) => enclosing(area, rest))
    );
    const there = near.filter(({ area }) => enclosing(area, rest) === most);
    const favoured = there.some(({ name }) => name === "favourite")
      ? there
      : there.map(({ area }): Reading => ({ area, name: "favourite" }));
    return there.length > 0 ? { ...span, readings: favoured } : span;
  });

const isHome = (area: Area, { countries }: Board) => {
  const country = countryOf(area);
  return country !== undefined && countries.has(country);
};

const mostNamedElsewhere = ({ readings }: Span, board: Board) => {
  const named = readings.every(({ area }) => area.kind === "city")
    ? readings.filter(({ name }) => name !== "other")
    : [];
  let top: Area | undefined;
  let most = FEWEST_NAMINGS_ELSEWHERE - 1;
  for (const { area } of named) {
    const times = board.elsewhere.get(area) ?? 0;
    if (times > most) {
      top = area;
      most = times;
    }
  }
  return top &&
    (isHome(top, board) || !readings.some(({ area }) => isHome(area, board)))
    ? top
    : undefined;
};

const isInCodedState = ({ parent }: Area, spans: readonly Span[]) =>
  parent?.kind === "state" &&
  spans.some(
    ({ code, readings }) => code && readings.some(({ area }) => area === parent)
  );

const best = (
  words: readonly string[],
  open: readonly Span[],
  board: Board,
  smallest: (span: Span, reading: Reading) => number
) => {
  let top: Choice | undefined;
  for (const span of open) {
    const rest = open.filter((other) => other !== span);
    const others = new Set(
      rest.flatMap(({ readings }) => readings.map(({ area }) => area))
    );
    const dwarfed = dwarfedIn(span);
    const known = mostNamedElsewhere(span, board);
    for (const reading of narrowed(span, board)) {
      const { area } = reading;
      const support = enclosing(
        area,
        dwarfed(reading)
          ? rest.filter((other) => backs(words, span, other))
          : rest
      );
      const echoed = others.has(area);
      const favoured = reading.name === "favourite";
      const backed = support > 0 || echoed || favoured;
      const guess =
        !backed &&
        area.weight < smallest(span, reading) &&
        !board.places.has(area) &&
        area !== known;
      const choice: Choice = {
        area,
        certain: backed || (area.kind !== "city" && span.readings.length === 1),
        echoed,
        favoured,
        inState: !dwarfed(reading) && isInCodedState(area, rest),
        span,
        support,
        weight:
          weighed(reading) *
          (isObscureCode(span, reading) ? OBSCURE_CODE_WEIGHT : 1) *
          (isHome(area, board) ? HOME_WEIGHT : 1) *
          (area === known ? NAMED_ELSEWHERE_WEIGHT : 1),
      };
      if (!guess && (!top || outranks(choice, top))) {
        top = choice;
      }
    }
  }
  return top;
};

const isCountry = (readings: readonly Reading[] | undefined) =>
  readings?.some(({ area }) => area.kind === "country") ?? false;

const namesACountry = (
  words: readonly string[],
  { at, length, readings }: Span
) => isCountry(readings) && !(length === 1 && CODE.test(words[at] ?? ""));

const asCountries = (spans: readonly Span[]): readonly Span[] =>
  spans.length >= FEWEST_COUNTRIES_IN_A_LIST &&
  spans.every(({ readings }) => isCountry(readings))
    ? spans.map((span) => ({
        ...span,
        readings: span.readings.filter(({ area }) => area.kind === "country"),
      }))
    : spans;

const inCountry = (
  words: readonly string[],
  spans: readonly Span[],
  country: Area | undefined
): readonly Span[] => {
  if (!country) {
    return spans;
  }
  const inside = spans.map((span) => ({
    ...span,
    readings: span.readings.filter(
      ({ area }) =>
        area === country || within(area, country) || within(country, area)
    ),
  }));
  const namesAnother = spans.some(
    (span, at) =>
      inside[at]?.readings.length === 0 && namesACountry(words, span)
  );
  return namesAnother
    ? spans
    : inside.filter(({ readings }) => readings.length > 0);
};

const inNamedCountry = (
  words: readonly string[],
  spans: readonly Span[]
): readonly Span[] => {
  const [named, ...others] = spans.filter((span) => namesACountry(words, span));
  const country = named?.readings.find(({ area }) => area.kind === "country");
  if (!country || others.length > 0) {
    return spans;
  }
  const liesThere = ({ readings }: Span) =>
    readings.some(({ area }) => within(area, country.area));
  return spans.some(liesThere)
    ? spans.filter(
        (span) =>
          span === named ||
          liesThere(span) ||
          (!span.code && span.readings.some(({ area }) => area.kind === "city"))
      )
    : spans;
};

const strays = (
  { area, span, support }: Choice,
  spans: readonly Span[],
  address: readonly Area[]
) => {
  const partOfAName = span.part && enclosing(area, spans) === 0;
  const farAway =
    area.kind === "city" &&
    address.length > 0 &&
    support === 0 &&
    !address.some((at) => countryOf(at) === countryOf(area));
  return partOfAName || farAway;
};

interface Given {
  readonly address: readonly Area[];
  readonly country: Area | undefined;
}

const resolvePiece = (
  index: Gazetteer,
  piece: string,
  board: Board,
  { address, country }: Given
) => {
  const phrase = phraseOf(piece);
  const { words } = phrase;
  const { spans, unknown } = spansOf(index, phrase);
  const there = inNamedCountry(words, inCountry(words, spans, country));
  const starts = new Set(there.map(({ at }) => at));
  const unread = new Set([
    ...unknown,
    ...spans.filter(({ at }) => !starts.has(at)).flatMap(wordsOf),
  ]);
  const found: Named[] = [];
  let open = addressed(asCountries(there), address);
  for (
    let choice = best(words, open, board, smallestAlone);
    choice;
    choice = best(words, open, board, smallestExtra)
  ) {
    const { area: chosen, span } = choice;
    if (found.length > 0 && strays(choice, spans, address)) {
      open = open.filter((other) => other !== span);
    } else {
      const town = townBefore(words, unread, open, span, chosen);
      found.push({
        area: town?.area ?? chosen,
        certain: choice.certain,
        span,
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
  }
  const site =
    unread.size > 0 || words.some((word) => SITES.has(searchable(word)));
  return found
    .toSorted((a, b) => a.span.at - b.span.at)
    .map((named) => ({ ...named, site }));
};

const NOWHERE: Board = {
  countries: new Set(),
  elsewhere: new Map(),
  places: new Set(),
};

const mostSpecific = (resolved: readonly Resolved[]) => {
  const unique = [
    ...new Map(
      resolved.map((one) => [pathOf(one.area).join("\n"), one])
    ).values(),
  ];
  return unique.filter(
    ({ area }) => !unique.some((other) => within(other.area, area))
  );
};

const currencyOf = ({ currencies }: Gazetteer, area: Area) => {
  const country = countryOf(area);
  return country && currencies.get(country);
};

const isState = ({ codes }: Gazetteer, code: string) =>
  codes.get(code)?.some(({ area }) => area.kind === "state") ?? false;

const inState = (index: Gazetteer, name: string, code: string) =>
  index.names
    .get(searchable(name))
    ?.some(
      ({ area }) => area.parent?.kind === "state" && area.parent.suffix === code
    );

const separated = (index: Gazetteer, name: string) =>
  name
    .trim()
    .replace(BUSINESS, "")
    .replace(
      SHARED_STATE,
      (
        whole,
        first: string,
        next: string | undefined,
        site: string | undefined,
        code: string
      ) => {
        if (!inState(index, first, code)) {
          return whole;
        }
        const second = next ?? site;
        if (second && inState(index, second, code)) {
          return `${first}, ${code} & ${second}, ${code}`;
        }
        return next ? whole : `${first}, ${code}`;
      }
    )
    .replaceAll(SAYS_NO_PLACE, "")
    .replaceAll(REMOTE_RUN_ON, "REMOTE ")
    .replace(STATE_FIRST, (whole, code: string, town: string) =>
      isState(index, code) ? `${town}, ${code}` : whole
    )
    .replaceAll(CODE_BEFORE_DOT, ", ")
    .replaceAll(
      SUBDIVIDED,
      (whole, place: string, code: string, country: string) =>
        isCountry(index.names.get(searchable(country))) &&
        !PLAIN_CODES.has(code)
          ? `${place}, ${country}`
          : whole
    );

const certainIn = (
  read: (location: Location) => readonly Resolved[],
  locations: readonly Location[]
) =>
  locations
    .flatMap((location) => read(location))
    .filter(({ certain }) => certain)
    .map(({ area }) => area);

export interface Located {
  readonly countrywide: boolean;
  readonly currencies: readonly string[];
  readonly places: readonly Place[];
}

const isCountrywide = ({ cityStates }: Gazetteer, named: readonly Resolved[]) =>
  named.length > 0 &&
  named.every(
    ({ area, given, site }) =>
      !given &&
      !site &&
      (area.kind === "region" ||
        (area.kind === "country" && !cityStates.has(area)))
  );

export const locator = (geography: Geography) => {
  const index = gazetteer(geography);
  const reader = (board: Board) => {
    const resolved = new Map<string, readonly Resolved[]>();
    const namedIn = (phrase: string, given: Given) =>
      phrase
        .split(PIECES)
        .flatMap((piece) => resolvePiece(index, piece, board, given));
    const placesIn = ({
      address,
      country = "",
      name,
    }: Location): readonly Resolved[] => {
      const nation = countryCoded(index, country);
      const at = namedIn(address, { address: [], country: nation }).map(
        ({ area }) => area
      );
      const named = namedIn(separated(index, name), {
        address: at,
        country: nation,
      });
      if (named.length > 0) {
        const northAmerican =
          NORTH_AMERICA.test(name) &&
          named.every(({ area }) => area.kind === "region");
        return (
          named.length > 1 ? named.filter(({ span }) => !span.zone) : named
        ).flatMap((one) =>
          northAmerican && one.area === index.northAmerica[0]?.parent
            ? index.northAmerica.map((area) => ({ ...one, area }))
            : [one]
        );
      }
      if (EVERYWHERE.test(name)) {
        return [];
      }
      const away = classifyWorkplace(name) === "remote";
      return [...at, nation]
        .map((area) => (away && area ? countryOf(area) : area))
        .filter((area) => area !== undefined)
        .map((area) => ({ area, certain: false, given: true }));
    };
    return (location: Location) => {
      const key = `${location.name}\n${location.address}\n${location.country ?? ""}`;
      const known = resolved.get(key) ?? placesIn(location);
      resolved.set(key, known);
      return known;
    };
  };
  const plainly = reader(NOWHERE);
  return (everywhere: readonly Location[]) => {
    const elsewhere = new Map<Area, number>();
    for (const area of certainIn(plainly, everywhere)) {
      elsewhere.set(area, (elsewhere.get(area) ?? 0) + 1);
    }
    const alone = reader({ ...NOWHERE, elsewhere });
    return (onBoard: readonly Location[]) => {
      const certain = certainIn(alone, onBoard);
      const read = reader({
        countries: new Set(
          certain
            .map((area) => countryOf(area))
            .filter((country) => country !== undefined)
        ),
        elsewhere,
        places: new Set(certain),
      });
      return (locations: readonly Location[]): Located => {
        const resolved = locations.flatMap((location) => read(location));
        const byName = resolved.filter(({ given }) => !given);
        const named = mostSpecific(byName.length > 0 ? byName : resolved);
        return {
          countrywide: isCountrywide(index, named),
          currencies: named
            .map(({ area }) => currencyOf(index, area))
            .filter((currency) => currency !== undefined),
          places: named.map(({ area }) => pathOf(area)),
        };
      };
    };
  };
};
