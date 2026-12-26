import { countsOf } from "./facet.ts";
import { dictionary, numbers, stringAt, strings } from "./table.ts";
import type { Numbers, Table } from "./table.ts";
import { lazy, searchable } from "./text.ts";
import { ROOT, ancestorAt, depthsOf, markDescendants } from "./tree.ts";
import type { Choice } from "./tree.ts";

const COUNTRY_JOBS = 25;
const CITY_JOBS = 250;
const MORE = ".more";
const SHOWN_PLACES = 3;

export const DEPTH = { city: 3, country: 1, region: 0, state: 2 } as const;

export type Place = readonly string[];

export const labelOf = (place: Place) => place.at(-1) ?? "";

const slugOf = (label: string) => searchable(label).replaceAll(" ", "-");

const withAncestors = (parent: readonly number[], set: readonly number[]) => {
  const reached = new Set<number>();
  for (const place of set) {
    for (
      let at = place;
      at !== ROOT && !reached.has(at);
      at = parent[at] ?? ROOT
    ) {
      reached.add(at);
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
  const countryOf = (at: number) =>
    ancestorAt(parent, depth, at, DEPTH.country);
  const busiest = (pick: (at: number) => boolean) =>
    label
      .flatMap((name, at) => (name !== "" && pick(at) ? [at] : []))
      .toSorted((a, b) => (jobs[b] ?? 0) - (jobs[a] ?? 0));
  const menu: Choice[] = [];
  const add = (name: string, slug: string, under: number) =>
    menu.push({ name, parent: under, slug }) - 1;
  const place = (at: number, under: number, name = label[at] ?? "") =>
    add(name, slugOf(label[at] ?? ""), under);
  for (const region of busiest((at) => depth[at] === DEPTH.region)) {
    const regionRow = place(region, ROOT);
    for (const country of busiest(
      (at) =>
        depth[at] === DEPTH.country &&
        parent[at] === region &&
        (jobs[at] ?? 0) >= COUNTRY_JOBS
    )) {
      const countryRow = place(country, regionRow);
      const cities = busiest(
        (at) => depth[at] === DEPTH.city && countryOf(at) === country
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

export const encodePlaces = (
  jobs: readonly { readonly places: readonly Place[] }[]
) => {
  const paths = dictionary();
  const label: string[] = [];
  const parent: number[] = [];
  const placeOf = (path: Place): number => {
    const above = path.length > 1 ? placeOf(path.slice(0, -1)) : ROOT;
    const at = paths.id(path.join("\n"));
    if (at === label.length) {
      label.push(labelOf(path));
      parent.push(above);
    }
    return at;
  };
  const sets = dictionary();
  const sizes: number[] = [];
  const members: number[] = [];
  const setOf = (set: readonly number[]) => {
    const at = sets.id(set.join(","));
    if (at === sizes.length) {
      members.push(...set);
      sizes.push(set.length);
    }
    return at;
  };

  const placed = jobs.map(({ places }) => places.map(placeOf));
  const location = Uint32Array.from(placed, setOf);
  return {
    columns: {
      place: label,
      placeParent: Uint32Array.from(parent, (above) => above - ROOT),
      setMembers: Uint32Array.from(members),
      setSize: Uint32Array.from(sizes),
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

const menuRowsOf = (
  menu: readonly Choice[],
  bySlug: ReadonlyMap<string, number>,
  parent: Int32Array,
  depth: Uint8Array
) => {
  const rows = new Int32Array(parent.length).fill(ROOT);
  const more = new Map<number, number>();
  for (const [row, choice] of menu.entries()) {
    const place = bySlug.get(choice.slug);
    if (place === undefined) {
      more.set(choice.parent, row);
    } else {
      rows[place] = row;
    }
  }
  for (let at = 0; at < rows.length; at += 1) {
    if (rows[at] === ROOT) {
      const above = rows[parent[at] ?? ROOT] ?? ROOT;
      rows[at] = depth[at] === DEPTH.city ? (more.get(above) ?? above) : above;
    }
  }
  return rows;
};

const startsOf = (sizes: Numbers) => {
  const starts = new Uint32Array(sizes.length + 1);
  for (const [at, size] of sizes.entries()) {
    starts[at + 1] = (starts[at] ?? 0) + size;
  }
  return starts;
};

export const decodePlaces = (
  table: Table<{ readonly places: readonly Choice[] }>
) => {
  const menu = table.meta.places;
  const label = strings(table, "place");
  const parent = Int32Array.from(
    numbers(table, "placeParent"),
    (above) => above + ROOT
  );
  const depth = lazy(() => depthsOf(parent));
  const bySlug = lazy(
    () =>
      new Map(
        Array.from({ length: label.count }, (_, at) => at)
          .filter((at) => ADDRESSABLE.has(depth()[at] ?? 0))
          .map((at) => [slugOf(stringAt(label, at)), at])
      )
  );
  return {
    bySlug,
    label,
    members: numbers(table, "setMembers"),
    menu,
    menuRows: lazy(() => menuRowsOf(menu, bySlug(), parent, depth())),
    parent,
    start: startsOf(numbers(table, "setSize")),
  };
};

type Places = ReturnType<typeof decodePlaces>;

const membersOf = (places: Places, set: number) =>
  places.members.subarray(places.start[set], places.start[set + 1]);

export const labelsOf = (places: Places, set: number) =>
  Array.from(membersOf(places, set), (place) => stringAt(places.label, place));

export const locationOf = (labels: readonly string[]) => {
  const more = labels.length - SHOWN_PLACES;
  return [
    ...labels.slice(0, SHOWN_PLACES),
    ...(more > 0 ? [`+${more}`] : []),
  ].join(" · ");
};

export const setsIn = (places: Places, slugs: readonly string[]) => {
  const wanted = new Set(slugs);
  const picked = Uint8Array.from(places.menuRows(), (row) =>
    Number(wanted.has(places.menu[row]?.slug ?? ""))
  );
  for (const slug of slugs) {
    const at = places.bySlug().get(slug);
    if (at !== undefined) {
      picked[at] = 1;
    }
  }
  markDescendants(places.parent, picked);
  return Uint8Array.from({ length: places.start.length - 1 }, (_, set) =>
    membersOf(places, set).some((place) => picked[place] === 1) ? 1 : 0
  );
};

export const countPlaced = (places: Places, amounts: Uint32Array) => {
  const { menu } = places;
  const menuRows = places.menuRows();
  const sums = new Uint32Array(menu.length);
  const reachedBy = new Int32Array(menu.length).fill(-1);
  for (const [set, amount] of amounts.entries()) {
    if (amount > 0) {
      for (const place of membersOf(places, set)) {
        for (
          let row = menuRows[place] ?? ROOT;
          row !== ROOT && reachedBy[row] !== set;
          row = menu[row]?.parent ?? ROOT
        ) {
          reachedBy[row] = set;
          sums[row] = (sums[row] ?? 0) + amount;
        }
      }
    }
  }
  return countsOf(
    menu.map(({ slug }) => slug),
    sums
  );
};
