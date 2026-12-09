import type { Place } from "@portfolio/core/places";
import { searchable } from "@portfolio/core/text";

import {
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
const HOME_WEIGHT = 3;
const DWARFED = 20;
const LONGEST_NAME = 5;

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

interface Span {
  readonly kind: "place";
  readonly at: number;
  readonly length: number;
  readonly readings: readonly Reading[];
  readonly zone: boolean;
}

interface Noise {
  readonly kind: "noise";
  readonly length: number;
}

interface Named {
  readonly area: Area;
  readonly certain: boolean;
  readonly place: Place;
  readonly span: Span;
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

const spanAt = (
  { codes, names }: Gazetteer,
  words: readonly string[],
  at: number,
  end: number
): Span | Noise | undefined => {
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
      return { kind: "noise", length };
    }
    const readings = [...(names.get(key) ?? []), ...coded];
    if (readings.length > 0) {
      return {
        at,
        kind: "place",
        length,
        readings,
        zone: TIME_ZONES.has(abbreviation),
      };
    }
  }
  return undefined;
};

const spansOf = (index: Gazetteer, words: readonly string[]) => {
  const spans: Span[] = [];
  const unknown = new Set<number>();
  for (let at = 0; at < words.length;) {
    const comma = words.indexOf(",", at);
    const read = spanAt(index, words, at, comma === -1 ? words.length : comma);
    if (read?.kind === "place") {
      spans.push(read);
    } else if (read === undefined && words[at] !== ",") {
      unknown.add(at);
    }
    at += read?.length ?? 1;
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
    .every((word) => word === "," || NOISE.has(searchable(word)));

const backs = (words: readonly string[], span: Span, other: Span) =>
  follows(words, span, other) &&
  !other.readings.some(
    ({ area, name }) => name === "favourite" && area.kind === "city"
  );

const smallestAlone = ({ kind }: Area) =>
  kind === "city" ? LONE_CITY_POPULATION : 0;
const smallestExtra = () => EXTRA_PLACE_POPULATION;

const best = (
  words: readonly string[],
  open: readonly Span[],
  board: Board,
  smallest: (area: Area) => number
) => {
  let top: Choice | undefined;
  for (const span of open) {
    const rest = open.filter((other) => other !== span);
    const others = new Set(
      rest.flatMap(({ readings }) => readings.map(({ area }) => area))
    );
    const largest = Math.max(
      ...span.readings.map((reading) =>
        reading.area.kind === "city" ? weighed(reading) : 0
      )
    );
    for (const reading of narrowed(span, board)) {
      const { area } = reading;
      const dwarfed =
        area.kind === "city" && weighed(reading) * DWARFED <= largest;
      const backers = dwarfed
        ? rest.filter((other) => backs(words, span, other))
        : rest;
      const support = new Set(
        backers.flatMap(({ readings }) =>
          readings
            .map(({ area: outer }) => outer)
            .filter((outer) => outer.kind !== "region" && within(area, outer))
        )
      ).size;
      const echoed = others.has(area);
      const favoured = reading.name === "favourite";
      const backed = support > 0 || echoed || favoured;
      const guess =
        !backed && area.weight < smallest(area) && !board.places.has(area);
      const country = countryOf(area);
      const choice: Choice = {
        area,
        certain: backed || (area.kind !== "city" && span.readings.length === 1),
        echoed,
        favoured,
        span,
        support,
        weight:
          weighed(reading) *
          (country !== undefined && board.countries.has(country)
            ? HOME_WEIGHT
            : 1),
      };
      if (!guess && (!top || outranks(choice, top))) {
        top = choice;
      }
    }
  }
  return top;
};

const resolvePiece = (index: Gazetteer, piece: string, board: Board) => {
  const words = piece.match(WORDS) ?? [];
  const { spans, unknown } = spansOf(index, words);
  const found: Named[] = [];
  let open = spans;
  for (
    let choice = best(words, open, board, smallestAlone);
    choice;
    choice = best(words, open, board, smallestExtra)
  ) {
    const { area: chosen, span } = choice;
    const town = townBefore(words, unknown, open, span, chosen);
    const area = town?.area ?? chosen;
    found.push({
      area,
      certain: choice.certain || town !== undefined,
      place: pathOf(area),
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
  return found.toSorted((a, b) => a.span.at - b.span.at);
};

const NOWHERE: Board = { countries: new Set(), places: new Set() };

const mostSpecific = (named: readonly Named[]) => {
  const unique = [
    ...new Map(named.map((one) => [one.place.join("\n"), one])).values(),
  ];
  return unique
    .filter(({ area }) => !unique.some((other) => within(other.area, area)))
    .map(({ place }) => place);
};

export const locator = (geography: Geography) => {
  const index = gazetteer(geography);
  const reader = (board: Board) => {
    const resolved = new Map<string, readonly Named[]>();
    const placesIn = (location: string) => {
      const named = location
        .split(PIECES)
        .flatMap((piece) => resolvePiece(index, piece, board));
      return named.length > 1 ? named.filter(({ span }) => !span.zone) : named;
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
      mostSpecific(locations.flatMap((location) => read(location)));
  };
};
