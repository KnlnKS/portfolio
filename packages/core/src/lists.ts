import { offsetsOf, u16, u32 } from "./table.ts";
import type { Table } from "./table.ts";

export interface Lists {
  readonly members: Uint32Array;
  readonly start: Uint32Array;
}

type Written = readonly (readonly number[])[];

const membersIn = (lists: Written) => Uint32Array.from(lists.flat());
const lengthsIn = (lists: Written) =>
  Uint16Array.from(lists, ({ length }) => length);

export const listsOf = (lists: Written): Lists => ({
  members: membersIn(lists),
  start: offsetsOf(lengthsIn(lists)),
});

export const listColumns = (name: string, lists: Written) => ({
  [name]: membersIn(lists),
  [`${name}Lengths`]: lengthsIn(lists),
});

export const listsFrom = (table: Table<unknown>, name: string): Lists => ({
  members: u32(table, name),
  start: offsetsOf(u16(table, `${name}Lengths`)),
});

export const membersOf = ({ members, start }: Lists, list: number) =>
  members.subarray(start[list], start[list + 1]);

export const holding = (lists: Lists, picked: ArrayLike<number>) =>
  Uint8Array.from({ length: lists.start.length - 1 }, (_, list) =>
    Number(membersOf(lists, list).some((member) => picked[member] === 1))
  );
