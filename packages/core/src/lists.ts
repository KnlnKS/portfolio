import { numbers } from "./table.ts";
import type { Numbers, Table } from "./table.ts";

export interface Lists {
  readonly members: Numbers;
  readonly start: Uint32Array;
}

export const startsOf = (sizes: Numbers) => {
  const starts = new Uint32Array(sizes.length + 1);
  for (const [at, size] of sizes.entries()) {
    starts[at + 1] = (starts[at] ?? 0) + size;
  }
  return starts;
};

type Written = readonly (readonly number[])[];

const membersIn = (lists: Written) => Uint32Array.from(lists.flat());
const lengthsIn = (lists: Written) =>
  Uint32Array.from(lists, ({ length }) => length);

export const listsOf = (lists: Written): Lists => ({
  members: membersIn(lists),
  start: startsOf(lengthsIn(lists)),
});

export const listColumns = (name: string, lists: Written) => ({
  [name]: membersIn(lists),
  [`${name}Lengths`]: lengthsIn(lists),
});

export const listsFrom = (table: Table<unknown>, name: string): Lists => ({
  members: numbers(table, name),
  start: startsOf(numbers(table, `${name}Lengths`)),
});

export const membersOf = ({ members, start }: Lists, list: number) =>
  members.subarray(start[list], start[list + 1]);

export const holding = (lists: Lists, picked: ArrayLike<number>) =>
  Uint8Array.from({ length: lists.start.length - 1 }, (_, list) =>
    Number(membersOf(lists, list).some((member) => picked[member] === 1))
  );
