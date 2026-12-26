import { Schema } from "effect";

const KINDS = {
  i32: Int32Array,
  u16: Uint16Array,
  u32: Uint32Array,
  u8: Uint8Array,
} as const;

type NumericKind = keyof typeof KINDS;
type Numeric = Int32Array | Uint8Array | Uint16Array | Uint32Array;

export interface Strings {
  readonly count: number;
  readonly offsets: Uint32Array;
  readonly text: string;
}

type Column = Numeric | Strings;

const Section = Schema.Struct({
  count: Schema.Int,
  kind: Schema.Literals(["i32", "u8", "u16", "u32", "str"]),
  name: Schema.String,
  offset: Schema.Int,
  size: Schema.Int,
});

export interface Table<Meta> {
  readonly columns: ReadonlyMap<string, Column>;
  readonly meta: Meta;
}

const align = (offset: number) => Math.ceil(offset / 4) * 4;

export const code = <A>(values: readonly A[], value: A | null) =>
  value === null ? 0 : values.indexOf(value) + 1;

export const uncode = <A>(values: readonly A[], stored: number | undefined) =>
  values[(stored ?? 0) - 1] ?? null;

export const dictionary = <A = string>(
  keyOf: (value: A) => unknown = (value) => value
) => {
  const ids = new Map<unknown, number>();
  const values: A[] = [];
  return {
    id: (value: A) => {
      const key = keyOf(value);
      const id = ids.get(key) ?? values.length;
      if (id === values.length) {
        ids.set(key, id);
        values.push(value);
      }
      return id;
    },
    values,
  };
};

const kindOf = (column: Numeric): NumericKind => {
  if (column instanceof Int32Array) {
    return "i32";
  }
  if (column instanceof Uint8Array) {
    return "u8";
  }
  return column instanceof Uint16Array ? "u16" : "u32";
};

const bytesOf = (column: Numeric) =>
  new Uint8Array(column.buffer, column.byteOffset, column.byteLength);

export const stringAt = (strings: Strings, index: number) =>
  strings.text.slice(strings.offsets[index], strings.offsets[index + 1]);

export const encodeTable = (
  meta: unknown,
  columns: Readonly<Record<string, Numeric | readonly string[]>>
) => {
  const encoder = new TextEncoder();
  const sections: (typeof Section.Type)[] = [];
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const push = (bytes: Uint8Array) => {
    const start = offset;
    chunks.push(bytes, new Uint8Array(align(bytes.length) - bytes.length));
    offset += align(bytes.length);
    return start;
  };

  for (const [name, column] of Object.entries(columns)) {
    if (ArrayBuffer.isView(column)) {
      sections.push({
        count: column.length,
        kind: kindOf(column),
        name,
        offset: push(bytesOf(column)),
        size: column.byteLength,
      });
      continue;
    }

    const text = encoder.encode(column.join(""));
    sections.push({
      count: column.length,
      kind: "str",
      name,
      offset: push(text),
      size: text.length,
    });
    push(bytesOf(Uint32Array.from(column, (value) => value.length)));
  }

  const header = encoder.encode(JSON.stringify({ meta, sections }));
  const base = align(4 + header.length);
  const out = new Uint8Array(base + offset);
  new DataView(out.buffer).setUint32(0, header.length, true);
  out.set(header, 4);

  let cursor = base;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
};

export const offsetsOf = (lengths: Uint16Array | Uint32Array) => {
  const offsets = new Uint32Array(lengths.length + 1);
  for (const [index, length] of lengths.entries()) {
    offsets[index + 1] = (offsets[index] ?? 0) + length;
  }
  return offsets;
};

export const decodeTable = <Meta>(
  buffer: ArrayBuffer,
  metaSchema: Schema.Codec<Meta, unknown>
): Table<Meta> => {
  const decoder = new TextDecoder();
  const headerLength = new DataView(buffer).getUint32(0, true);
  const { meta, sections } = Schema.decodeSync(
    Schema.fromJsonString(
      Schema.Struct({ meta: metaSchema, sections: Schema.Array(Section) })
    )
  )(decoder.decode(new Uint8Array(buffer, 4, headerLength)));
  const base = align(4 + headerLength);

  return {
    columns: new Map(
      sections.map(({ count, kind, name, offset, size }): [string, Column] => [
        name,
        kind === "str"
          ? {
              count,
              offsets: offsetsOf(
                new Uint32Array(buffer, base + offset + align(size), count)
              ),
              text: decoder.decode(new Uint8Array(buffer, base + offset, size)),
            }
          : new KINDS[kind](buffer, base + offset, count),
      ])
    ),
    meta,
  };
};

const column =
  <C extends Column>(matches: (value: Column) => value is C, label: string) =>
  (table: Table<unknown>, name: string) => {
    const value = table.columns.get(name);
    if (value === undefined || !matches(value)) {
      throw new TypeError(`Snapshot column "${name}" is not ${label}`);
    }
    return value;
  };

export const i32 = column((v) => v instanceof Int32Array, "i32");
export const u8 = column((v) => v instanceof Uint8Array, "u8");
export const u16 = column((v) => v instanceof Uint16Array, "u16");
export const u32 = column((v) => v instanceof Uint32Array, "u32");
export const strings = column(
  (v): v is Strings => !ArrayBuffer.isView(v),
  "strings"
);
