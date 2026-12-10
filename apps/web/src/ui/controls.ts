import { ROOT, depthsOf, markDescendants } from "@portfolio/core/tree";
import type { Choice } from "@portfolio/core/tree";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import {
  ChevronDown,
  ListFilter,
  Square,
  SquareCheck,
  SquareMinus,
  Star,
  X,
} from "lucide";
import type { IconNode, SVGProps } from "lucide";

import { toggled } from "../routes.ts";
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

export const Logo = <M>(
  h: Html.H<M>,
  domain: string,
  size: 24 | 32 | 48 | 64,
  alt = ""
) =>
  h.img.class("logo").attrs({
    alt,
    decoding: "async",
    height: `${size}`,
    loading: "lazy",
    src: `https://www.google.com/s2/favicons?sz=${size > 32 ? 128 : 64}&domain=${domain}`,
    width: `${size}`,
  });

interface Change {
  readonly value: string;
}

interface Option extends Choice {
  readonly domain?: string;
}

export const flat = (
  options: readonly Omit<Option, "parent">[]
): readonly Option[] => options.map((option) => ({ ...option, parent: ROOT }));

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

export const mixedIn = (list: readonly Choice[], ticked: Uint8Array) => {
  const mixed = new Uint8Array(list.length);
  for (let row = list.length - 1; row >= 0; row -= 1) {
    const parent = list[row]?.parent ?? ROOT;
    if (
      parent !== ROOT &&
      ticked[parent] !== 1 &&
      (ticked[row] === 1 || mixed[row] === 1)
    ) {
      mixed[parent] = 1;
    }
  }
  return mixed;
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
  body: View.Children<M, never>,
  opened?: M
) => {
  const id = `${title.toLowerCase().replaceAll(" ", "-")}-menu`;
  const pick = h.button
    .class("pick")
    .attrs({ popovertarget: id, type: "button" })
    .children(summary || title, Icon(h, ChevronDown));
  return h.div
    .class("menu", summary !== false && "on")
    .children(
      opened === undefined ? pick : pick.on("click", opened),
      h.div.class("options").attrs({ id, popover: "auto" }).children(body)
    );
};

const CHECKS = {
  false: Square,
  mixed: SquareMinus,
  true: SquareCheck,
} as const;

const checkedAt = (ticked: Uint8Array, mixed: Uint8Array, at: number) => {
  if (ticked[at] === 1) {
    return "true";
  }
  return mixed[at] === 1 ? "mixed" : "false";
};

export interface Fold<M> {
  readonly open: readonly string[];
  readonly set: (open: readonly string[]) => M;
}

export const Menu = <M>(
  h: Html.H<M>,
  title: string,
  list: readonly Option[],
  picked: readonly string[],
  set: (change: Change) => M,
  fold?: Fold<M>
) => {
  const ticked = tickedIn(list, picked);
  const mixed = mixedIn(list, ticked);
  const parents = parentsOf(list);
  const depth = depthsOf(parents);
  const nested = new Set(parents);
  const open = new Set(fold?.open);
  const shown = Uint8Array.from(list, ({ parent }) =>
    parent === ROOT || fold === undefined ? 1 : 0
  );
  for (const [at, { parent }] of list.entries()) {
    if (shown[parent] === 1 && open.has(list[parent]?.slug ?? "")) {
      shown[at] = 1;
    }
  }
  const chosen = new Set(picked);
  const names = list.flatMap(({ slug }, at) =>
    chosen.has(slug) ? [uniqueName(list, at)] : []
  );
  return Popover(
    h,
    title,
    names.length > 0 &&
      (names.length > 2 ? `${title}: ${names.length}` : names.join(", ")),
    list.flatMap(({ domain, name, slug }, at) => {
      const checked = checkedAt(ticked, mixed, at);
      return shown[at] === 1
        ? [
            h.div
              .key(slug)
              .class(
                "choice",
                ticked[at] === 1 && !chosen.has(slug) && "implied"
              )
              .attr("data-depth", `${depth[at]}`)
              .children(
                h.button
                  .attrs({
                    "aria-checked": checked,
                    role: "checkbox",
                    type: "button",
                  })
                  .on("click", () =>
                    set({ value: toggledIn(list, picked, at).join(",") })
                  )
                  .children(
                    Icon(h, CHECKS[checked]),
                    domain !== undefined && Logo(h, domain, 24),
                    name
                  ),
                fold !== undefined &&
                  nested.has(at) &&
                  h.button
                    .class("fold")
                    .attrs({
                      "aria-expanded": `${open.has(slug)}`,
                      "aria-label": `Inside ${name}`,
                      type: "button",
                    })
                    .on("click", fold.set(toggled(fold.open, slug)))
                    .children(Icon(h, ChevronDown))
              ),
          ]
        : [];
    }),
    fold?.set(list.flatMap(({ slug }, at) => (mixed[at] === 1 ? [slug] : [])))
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
