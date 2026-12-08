import { Schema } from "effect";

import { dictionary, stringAt, strings, u32 } from "./table.ts";
import type { Table } from "./table.ts";
import { lazy, searchable } from "./text.ts";

const COUNTRY_JOBS = 25;
const CITY_JOBS = 250;
const MORE = ".more";
const SHOWN_PLACES = 3;

export const DEPTH = { city: 3, country: 1, region: 0, state: 2 } as const;

export type Place = readonly string[];

export interface Located {
  readonly places: readonly Place[];
}

export const PlaceChoice = Schema.Struct({
  name: Schema.String,
  parent: Schema.Int,
  slug: Schema.String,
});
type PlaceChoice = typeof PlaceChoice.Type;

const slugOf = (label: string) => searchable(label).replaceAll(" ", "-");

const depthsOf = (parent: ArrayLike<number>) => {
  const depth = new Uint8Array(parent.length);
  for (let at = 0; at < depth.length; at += 1) {
    const above = parent[at] ?? 0;
    depth[at] = above > 0 ? (depth[above - 1] ?? 0) + 1 : 0;
  }
  return depth;
};

const withAncestors = (parent: readonly number[], set: readonly number[]) => {
  const reached = new Set<number>();
  for (const place of set) {
    for (let at = place + 1; at > 0 && !reached.has(at - 1);) {
      reached.add(at - 1);
      at = parent[at - 1] ?? 0;
    }
  }
  return reached;
};

const menuOf = (
  label: readonly string[],
  parent: readonly number[],
  sets: readonly (readonly number[])[]
) => {
  const jobs = new Uint32Array(label.length);
  for (const set of sets) {
    for (const place of withAncestors(parent, set)) {
      jobs[place] = (jobs[place] ?? 0) + 1;
    }
  }
  const depth = depthsOf(parent);
  const above = (at: number) => (parent[at] ?? 0) - 1;
  const busiest = (pick: (at: number) => boolean) =>
    label
      .flatMap((name, at) => (name !== "" && pick(at) ? [at] : []))
      .toSorted((a, b) => (jobs[b] ?? 0) - (jobs[a] ?? 0));
  const menu: PlaceChoice[] = [];
  const add = (name: string, slug: string, under: number) =>
    menu.push({ name, parent: under, slug }) - 1;
  const place = (at: number, under: number, name = label[at] ?? "") =>
    add(name, slugOf(label[at] ?? ""), under);
  for (const region of busiest((at) => depth[at] === DEPTH.region)) {
    const regionRow = place(region, -1);
    for (const country of busiest(
      (at) =>
        depth[at] === DEPTH.country &&
        above(at) === region &&
        (jobs[at] ?? 0) >= COUNTRY_JOBS
    )) {
      const countryRow = place(country, regionRow);
      const cities = busiest(
        (at) => depth[at] === DEPTH.city && above(above(at)) === country
      );
      const listed = cities.filter((at) => (jobs[at] ?? 0) >= CITY_JOBS);
      for (const city of listed) {
        const name = label[city] ?? "";
        place(city, countryRow, name.slice(0, name.lastIndexOf(", ")));
      }
      if (listed.length > 0 && listed.length < cities.length) {
        add("More cities", slugOf(label[country] ?? "") + MORE, countryRow);
      }
    }
  }
  return menu;
};

export const encodePlaces = (jobs: readonly Located[]) => {
  const paths = dictionary();
  const label: string[] = [];
  const parent: number[] = [];
  const placeOf = (path: Place): number => {
    const above = path.length > 1 ? placeOf(path.slice(0, -1)) + 1 : 0;
    const at = paths.id(path.join("\n"));
    if (at === label.length) {
      label.push(path.at(-1) ?? "");
      parent.push(above);
    }
    return at;
  };
  const sets = dictionary();
  const start = [0];
  const members: number[] = [];
  const setOf = (set: readonly number[]) => {
    const at = sets.id(set.join(","));
    if (at === start.length - 1) {
      members.push(...set);
      start.push(members.length);
    }
    return at;
  };

  const placed = jobs.map(({ places }) => places.map(placeOf));
  const location = Uint32Array.from(placed, setOf);
  return {
    columns: {
      place: label,
      placeParent: Uint32Array.from(parent),
      setMembers: Uint32Array.from(members),
      setStart: Uint32Array.from(start),
    },
    location,
    menu: menuOf(label, parent, placed),
  };
};

const ADDRESSABLE: ReadonlySet<number> = new Set([
  DEPTH.region,
  DEPTH.country,
  DEPTH.city,
]);

export const decodePlaces = (table: Table<unknown>) => {
  const label = strings(table, "place");
  const parent = u32(table, "placeParent");
  const depth = lazy(() => depthsOf(parent));
  return {
    bySlug: lazy(
      () =>
        new Map(
          Array.from({ length: label.count }, (_, at) => at)
            .filter((at) => ADDRESSABLE.has(depth()[at] ?? 0))
            .map((at) => [slugOf(stringAt(label, at)), at])
        )
    ),
    depth,
    label,
    members: u32(table, "setMembers"),
    parent,
    start: u32(table, "setStart"),
  };
};

type Places = ReturnType<typeof decodePlaces>;

const membersOf = (places: Places, set: number) =>
  places.members.subarray(places.start[set], places.start[set + 1]);

export const locationOf = (places: Places, set: number) => {
  const labels = [...membersOf(places, set)].map((place) =>
    stringAt(places.label, place)
  );
  const more = labels.length - SHOWN_PLACES;
  return [
    ...labels.slice(0, SHOWN_PLACES),
    ...(more > 0 ? [`+${more}`] : []),
  ].join(" · ");
};

const unlistedCities = (
  places: Places,
  menu: readonly PlaceChoice[],
  countries: ReadonlySet<number>,
  picked: Uint8Array
) => {
  const listed = new Set(menu.map(({ slug }) => places.bySlug().get(slug)));
  const depth = places.depth();
  const above = (at: number) => (places.parent[at] ?? 0) - 1;
  for (let at = 0; at < picked.length; at += 1) {
    if (
      depth[at] === DEPTH.city &&
      countries.has(above(above(at))) &&
      !listed.has(at)
    ) {
      picked[at] = 1;
    }
  }
};

export const setsIn = (
  places: Places,
  menu: readonly PlaceChoice[],
  slugs: readonly string[]
) => {
  const picked = new Uint8Array(places.parent.length);
  const more = new Set<number>();
  for (const slug of slugs) {
    const country = slug.endsWith(MORE)
      ? places.bySlug().get(slug.slice(0, -MORE.length))
      : undefined;
    const at = places.bySlug().get(slug);
    if (country !== undefined) {
      more.add(country);
    } else if (at !== undefined) {
      picked[at] = 1;
    }
  }
  if (more.size > 0) {
    unlistedCities(places, menu, more, picked);
  }
  for (let at = 0; at < picked.length; at += 1) {
    const above = places.parent[at] ?? 0;
    if (above > 0 && picked[above - 1] === 1) {
      picked[at] = 1;
    }
  }
  return Uint8Array.from({ length: places.start.length - 1 }, (_, set) =>
    membersOf(places, set).some((place) => picked[place] === 1) ? 1 : 0
  );
};
