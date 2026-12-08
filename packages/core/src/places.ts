import { dictionary, stringAt, strings, u32 } from "./table.ts";
import type { Strings, Table } from "./table.ts";
import { lazy, markHits, searchable, searchableColumn } from "./text.ts";

const TOP_PLACES = 100;
const SHOWN_PLACES = 3;

export type Place = readonly string[];

export interface Spelling {
  readonly name: string;
  readonly place: Place;
}

export interface Located {
  readonly places: readonly Place[];
  readonly spellings: readonly Spelling[];
}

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

const busiest = (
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
  return label
    .map((name, at) => ({ jobs: jobs[at] ?? 0, name }))
    .toSorted((a, b) => b.jobs - a.jobs)
    .slice(0, TOP_PLACES)
    .map(({ name }) => name);
};

const commonest = (votes: ReadonlyMap<number, number>) => {
  let top = 0;
  for (const [place, count] of votes) {
    if (count > (votes.get(top) ?? 0)) {
      top = place;
    }
  }
  return top;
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
  const named = new Map<string, Map<number, number>>();
  for (const { spellings } of jobs) {
    for (const { name, place } of spellings) {
      const key = searchable(name);
      const votes = named.get(key) ?? new Map<number, number>();
      const at = placeOf(place);
      named.set(key, votes.set(at, (votes.get(at) ?? 0) + 1));
    }
  }
  const words = label.map((name) => ` ${searchable(name)} `);
  const useful = Array.from(named, ([key, votes]) => ({
    at: commonest(votes),
    key,
  })).filter(
    ({ at, key }) =>
      !words[at]?.includes(key) &&
      !words.some(
        (name, other) =>
          name.includes(` ${key} `) && !withAncestors(parent, [other]).has(at)
      )
  );

  return {
    columns: {
      alias: useful.map(({ key }) => key),
      aliasPlace: Uint32Array.from(useful, ({ at }) => at),
      place: label,
      placeParent: Uint32Array.from(parent),
      setMembers: Uint32Array.from(members),
      setStart: Uint32Array.from(start),
    },
    location,
    topPlaces: busiest(label, parent, placed),
  };
};

export const decodePlaces = (table: Table<unknown>) => {
  const label = strings(table, "place");
  return {
    alias: strings(table, "alias"),
    aliasPlace: u32(table, "aliasPlace"),
    label,
    members: u32(table, "setMembers"),
    parent: u32(table, "placeParent"),
    searchable: lazy(() => searchableColumn(label)),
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

const equalTo = (column: Strings, needle: string) =>
  Uint8Array.from({ length: column.count }, (_, at) =>
    stringAt(column, at) === needle ? 1 : 0
  );

export const setsWithin = (places: Places, needle: string) => {
  const labels = places.searchable();
  const exact = equalTo(labels, needle);
  const exactAlias = equalTo(places.alias, needle);
  const named = exact.includes(1) || exactAlias.includes(1);
  const picked = named ? exact : markHits(labels.text, labels, needle);
  const aliased = named
    ? exactAlias
    : markHits(places.alias.text, places.alias, needle);
  for (let at = 0; at < aliased.length; at += 1) {
    if (aliased[at] === 1) {
      picked[places.aliasPlace[at] ?? 0] = 1;
    }
  }
  for (let at = 0; at < picked.length; at += 1) {
    const parent = places.parent[at] ?? 0;
    if (parent > 0 && picked[parent - 1] === 1) {
      picked[at] = 1;
    }
  }
  return Uint8Array.from({ length: places.start.length - 1 }, (_, set) =>
    membersOf(places, set).some((place) => picked[place] === 1) ? 1 : 0
  );
};
