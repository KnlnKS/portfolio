import { Schema } from "effect";

const KINDS = {
  u16: Uint16Array,
  u32: Uint32Array,
  u8: Uint8Array,
} as const;

export type Numbers = Uint8Array | Uint16Array | Uint32Array;

export interface Strings {
  readonly count: number;
  readonly offsets: Uint32Array;
  readonly text: string;
}

type Column = Numbers | Strings;

const Kind = Schema.Literals(["str", "u8", "u16", "u32"]);
type Kind = typeof Kind.Type;

const Section = Schema.Struct({
  count: Schema.Int,
  kind: Kind,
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

const SEPARATOR = "\n";

const narrowest = (values: Uint32Array) => {
  let most = 0;
  for (const value of values) {
    most = Math.max(most, value);
  }
  if (most < 2 ** 8) {
    return "u8";
  }
  return most < 2 ** 16 ? "u16" : "u32";
};

export const stringAt = ({ offsets, text }: Strings, index: number) =>
  text.slice(offsets[index], (offsets[index + 1] ?? 0) - SEPARATOR.length);

const encoder = new TextEncoder();

type Written = Uint32Array | readonly string[];

const packed = (
  column: Written
): { readonly bytes: Uint8Array; readonly kind: Kind } => {
  if (column instanceof Uint32Array) {
    const kind = narrowest(column);
    return { bytes: new Uint8Array(KINDS[kind].from(column).buffer), kind };
  }
  const lines = column.map((text) => text.replaceAll(SEPARATOR, " "));
  return {
    bytes: encoder.encode(lines.map((line) => line + SEPARATOR).join("")),
    kind: "str",
  };
};

export const encodeTable = (
  meta: unknown,
  columns: Readonly<Record<string, Written>>
) => {
  const sections: (typeof Section.Type)[] = [];
  const chunks: Uint8Array[] = [];
  let offset = 0;

  for (const [name, column] of Object.entries(columns)) {
    const { bytes, kind } = packed(column);
    sections.push({
      count: column.length,
      kind,
      name,
      offset,
      size: bytes.length,
    });
    chunks.push(bytes, new Uint8Array(align(bytes.length) - bytes.length));
    offset += align(bytes.length);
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

const offsetsOf = (text: string, count: number) => {
  const offsets = new Uint32Array(count + 1);
  for (let row = 0; row < count; row += 1) {
    offsets[row + 1] = text.indexOf(SEPARATOR, offsets[row]) + 1;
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
      sections.map(({ count, kind, name, offset, size }): [string, Column] => {
        if (kind !== "str") {
          return [
            name,
            new KINDS[kind](buffer, base + offset, count).slice(0, count),
          ];
        }
        const text = decoder.decode(
          new Uint8Array(buffer, base + offset, size)
        );
        return [name, { count, offsets: offsetsOf(text, count), text }];
      })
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

export const numbers = column(
  (v): v is Numbers => ArrayBuffer.isView(v),
  "numbers"
);
export const strings = column(
  (v): v is Strings => !ArrayBuffer.isView(v),
  "strings"
);
