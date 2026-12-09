import { Schema } from "effect";

export const ROOT = -1;

export const Choice = Schema.Struct({
  name: Schema.String,
  parent: Schema.Int,
  slug: Schema.String,
});
export type Choice = typeof Choice.Type;

export const depthsOf = (parents: ArrayLike<number>) => {
  const depth = new Uint8Array(parents.length);
  for (let at = 0; at < parents.length; at += 1) {
    const parent = parents[at] ?? ROOT;
    depth[at] = parent === ROOT ? 0 : (depth[parent] ?? 0) + 1;
  }
  return depth;
};

export const markDescendants = (
  parents: ArrayLike<number>,
  marked: Uint8Array
) => {
  for (let at = 0; at < marked.length; at += 1) {
    if (marked[parents[at] ?? ROOT] === 1) {
      marked[at] = 1;
    }
  }
  return marked;
};

export const ancestorAt = (
  parents: ArrayLike<number>,
  depth: ArrayLike<number>,
  at: number,
  level: number
) => {
  let node = at;
  while ((depth[node] ?? 0) > level) {
    node = parents[node] ?? ROOT;
  }
  return node;
};
