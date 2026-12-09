import { ROOT, depthsOf, markDescendants } from "@portfolio/core/tree";
import type { Choice } from "@portfolio/core/tree";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ChevronDown, ListFilter, Square, SquareCheck, Star, X } from "lucide";
import type { IconNode, SVGProps } from "lucide";

import { count } from "./format.ts";

const SHAPES = [
  "circle",
  "ellipse",
  "line",
  "path",
  "polygon",
  "polyline",
  "rect",
] as const;

type Shape = (typeof SHAPES)[number];

const isShape = (tag: string): tag is Shape =>
  SHAPES.some((shape) => shape === tag);

const written = (attrs: SVGProps): Record<string, string> =>
  Object.fromEntries(
    Object.entries(attrs).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, `${value}`]]
    )
  );

const Icon = <M>(h: Html.H<M>, node: IconNode) =>
  h.svg
    .class("icon")
    .attrs({
      "aria-hidden": "true",
      fill: "none",
      stroke: "currentColor",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "stroke-width": "2",
      viewBox: "0 0 24 24",
    })
    .children(
      node.flatMap(([tag, attrs]) =>
        isShape(tag) ? [h[tag].attrs(written(attrs))] : []
      )
    );

const IconButton = <M>(
  h: Html.H<M>,
  label: string,
  icon: IconNode,
  message: M,
  ...kinds: readonly (string | false)[]
) =>
  h.button
    .class("icon-button", ...kinds)
    .attrs({ "aria-label": label, type: "button" })
    .on("click", message)
    .children(Icon(h, icon));

interface Change {
  readonly value: string;
}

export const flat = (
  options: readonly Omit<Choice, "parent">[]
): readonly Choice[] =>
  options.map(({ name, slug }) => ({ name, parent: ROOT, slug }));

export const SearchField = <M>(
  h: Html.H<M>,
  title: string,
  value: string | undefined,
  set: (change: Change) => M,
  hint = title
) =>
  h.input
    .class("search")
    .attrs({ "aria-label": title, placeholder: hint, type: "search" })
    .value(value ?? "")
    .on("input", set);

export const TextButton = <M>(
  h: Html.H<M>,
  text: string,
  message: M,
  ...kinds: readonly (string | false)[]
) =>
  h.button
    .class("text-button", ...kinds)
    .attr("type", "button")
    .on("click", message)
    .children(text);

export const SaveButton = <M>(h: Html.H<M>, saved: boolean, message: M) =>
  IconButton(h, "Save", Star, message, "save", saved && "on").attr(
    "aria-pressed",
    `${saved}`
  );

export const HideButton = <M>(h: Html.H<M>, message: M) =>
  IconButton(h, "Hide", X, message);

export const FilterButton = <M>(
  h: Html.H<M>,
  panel: string,
  open: boolean,
  filters: number,
  message: M
) =>
  h.button
    .class("filter-button", filters > 0 && "on")
    .attrs({
      "aria-controls": panel,
      "aria-expanded": `${open}`,
      "aria-label": "Filters",
      type: "button",
    })
    .on("click", message)
    .children(
      Icon(h, ListFilter),
      filters > 0 && h.span.class("count").children(`${filters}`)
    );

export const Toggle = <M>(
  h: Html.H<M>,
  title: string,
  value: string | undefined,
  set: (change: Change) => M
) =>
  h.button
    .class("toggle")
    .attrs({ "aria-pressed": `${Boolean(value)}`, type: "button" })
    .on("click", set({ value: value ? "" : "1" }))
    .children(title);

const parentsOf = (list: readonly Choice[]) => list.map(({ parent }) => parent);

export const tickedIn = (
  list: readonly Choice[],
  picked: readonly string[]
) => {
  const chosen = new Set(picked);
  return markDescendants(
    parentsOf(list),
    Uint8Array.from(list, ({ slug }) => (chosen.has(slug) ? 1 : 0))
  );
};

export const toggledIn = (
  list: readonly Choice[],
  picked: readonly string[],
  at: number
) => {
  const ticked = tickedIn(list, picked);
  const on = ticked[at] === 1 ? 0 : 1;
  const inside = new Set([at]);
  for (let row = at; row < list.length; row += 1) {
    if (row === at || inside.has(list[row]?.parent ?? ROOT)) {
      inside.add(row);
      ticked[row] = on;
    }
  }
  if (on === 0) {
    for (
      let up = list[at]?.parent ?? ROOT;
      up !== ROOT;
      up = list[up]?.parent ?? ROOT
    ) {
      ticked[up] = 0;
    }
  }
  const parents = new Set<number>();
  const short = new Set<number>();
  for (let row = list.length - 1; row >= 0; row -= 1) {
    if (parents.has(row) && !short.has(row)) {
      ticked[row] = 1;
    }
    const parent = list[row]?.parent ?? ROOT;
    parents.add(parent);
    if (ticked[row] === 0) {
      short.add(parent);
    }
  }
  return list.flatMap(({ parent, slug }, row) =>
    ticked[row] === 1 && ticked[parent] !== 1 ? [slug] : []
  );
};

export const uniqueName = (list: readonly Choice[], at: number) => {
  const { name = "", parent = ROOT } = list[at] ?? {};
  const above = list[parent];
  return above && list.some((other, row) => row !== at && other.name === name)
    ? `${name} (${above.name})`
    : name;
};

const Popover = <M>(
  h: Html.H<M>,
  title: string,
  summary: string | false,
  body: View.Children<M, never>
) => {
  const id = `${title.toLowerCase().replaceAll(" ", "-")}-menu`;
  return h.div.class("menu", summary !== false && "on").children(
    h.button
      .class("pick")
      .attrs({ popovertarget: id, type: "button" })
      .children(summary || title, Icon(h, ChevronDown)),
    h.div.class("options").attrs({ id, popover: "auto" }).children(body)
  );
};

export const Menu = <M>(
  h: Html.H<M>,
  title: string,
  list: readonly Choice[],
  picked: readonly string[],
  set: (change: Change) => M
) => {
  const ticked = tickedIn(list, picked);
  const depth = depthsOf(parentsOf(list));
  const chosen = new Set(picked);
  const names = list.flatMap(({ slug }, at) =>
    chosen.has(slug) ? [uniqueName(list, at)] : []
  );
  return Popover(
    h,
    title,
    names.length > 0 &&
      (names.length > 2 ? `${title}: ${names.length}` : names.join(", ")),
    list.map(({ name, slug }, at) =>
      h.button
        .key(slug)
        .class(ticked[at] === 1 && !chosen.has(slug) && "implied")
        .attrs({
          "aria-checked": `${ticked[at] === 1}`,
          "data-depth": `${depth[at]}`,
          role: "checkbox",
          type: "button",
        })
        .on("click", () =>
          set({ value: toggledIn(list, picked, at).join(",") })
        )
        .children(Icon(h, ticked[at] === 1 ? SquareCheck : Square), name)
    )
  );
};

export const Slider = <M>(
  h: Html.H<M>,
  title: string,
  stops: readonly (readonly [value: string, name: string])[],
  value: string | undefined,
  set: (change: Change) => M
) => {
  const at = Math.max(
    0,
    stops.findIndex(([stop]) => stop === value)
  );
  const name = stops[at]?.[1] ?? title;
  return Popover(h, title, at > 0 && name, [
    h.label.class("slider").children(
      name,
      h.input
        .attrs({
          "aria-valuetext": name,
          max: `${stops.length - 1}`,
          min: "0",
          type: "range",
        })
        .value(`${at}`)
        .on("input", ({ value: stop }) =>
          set({ value: stops[Number(stop)]?.[0] ?? "" })
        )
    ),
  ]);
};

export const Pager = <M>(
  h: Html.H<M>,
  page: number,
  total: number,
  size: number,
  totalled: (total: number) => string,
  go: (page: number) => M
) => {
  const last = Math.min(total, page * size);
  return h.nav
    .class("pager")
    .attr("aria-label", "Pages")
    .children(
      TextButton(h, "Previous", go(page - 1)).disabled(page <= 1),
      h.span(
        total > 0 &&
          `${count((page - 1) * size + 1)}–${count(last)} of ${totalled(total)}`
      ),
      TextButton(h, "Next", go(page + 1)).disabled(last >= total)
    );
};
