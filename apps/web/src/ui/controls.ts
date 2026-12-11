import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import type { Renderer, View } from "effect/ui";
import {
  Html,
  HtmlCommand,
  HtmlKeyboard,
  HtmlSubscription,
} from "effect/ui/html";
import {
  ArrowDownUp,
  ChevronDown,
  Circle,
  CircleDot,
  ExternalLink as ExternalIcon,
  ListFilter,
  Star,
  X,
} from "lucide";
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

export const Icon = <M>(h: Html.H<M>, node: IconNode) =>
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

export const IconToggle = <M>(
  h: Html.H<M>,
  label: string,
  icon: IconNode,
  pressed: boolean,
  message: M,
  ...kinds: readonly string[]
) =>
  h.button
    .class("icon-button", ...kinds)
    .attrs({
      "aria-label": label,
      "aria-pressed": `${pressed}`,
      type: "button",
    })
    .on("click", message)
    .children(Icon(h, icon));

export const Logo = <M>(
  h: Html.H<M>,
  domain: string,
  size: 24 | 32 | 48 | 64
) =>
  h.img.class("logo").attrs({
    alt: "",
    decoding: "async",
    height: `${size}`,
    loading: "lazy",
    src: `https://www.google.com/s2/favicons?sz=${size > 32 ? 128 : 64}&domain=${domain}`,
    width: `${size}`,
  });

export const ExternalLink = <M>(
  h: Html.H<M>,
  href: string,
  text: string,
  ...kinds: readonly string[]
) =>
  h.a
    .class("external", ...kinds)
    .attrs({ href, rel: "noopener", target: "_blank" })
    .children(text, Icon(h, ExternalIcon));

export const focus = <N extends HTMLElement>(ref: Renderer.Ref<N>) =>
  HtmlCommand.focus(ref, () => Component.noop);

interface Change {
  readonly value: string;
}

const SearchMessage = UiSchema.TaggedEnum({
  PressedEscape: {},
  PressedSlash: {},
  Typed: { value: Schema.String },
});

const SearchEvent = UiSchema.TaggedEnum({ Changed: { value: Schema.String } });

const Search = Html.ref("Search", "input");

export const SearchField = Html.component({
  events: SearchEvent,
  message: SearchMessage,
  model: Schema.Struct({}),
  name: "SearchField",
  props: Schema.Struct({
    autofocus: Schema.Boolean,
    hint: Schema.String,
    title: Schema.String,
    value: Schema.String,
  }),
}).make({
  init: () => ({}),
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      { key: "/", message: SearchMessage.PressedSlash() },
    ]),
  ],
  update: {
    PressedEscape: ($) => $.emit(SearchEvent.Changed({ value: "" })),
    PressedSlash: ($) => $.run(focus(Search)),
    Typed: ($, { value }) => $.emit(SearchEvent.Changed({ value })),
  },
  view: (h) =>
    h.input
      .class("search")
      .ref(Search)
      .attrs({
        "aria-keyshortcuts": "/",
        "aria-label": h.props.title,
        autofocus: h.props.autofocus ? "" : undefined,
        placeholder: h.props.hint,
        type: "search",
      })
      .value(h.props.value)
      .on("input", ({ value }) => SearchMessage.Typed({ value }))
      .on(
        "keydown",
        HtmlKeyboard.shortcuts(
          h.props.value === ""
            ? []
            : [
                {
                  key: "Escape",
                  message: SearchMessage.PressedEscape(),
                  whileTyping: true,
                },
              ]
        ),
        { preventDefault: true }
      ),
});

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
  IconToggle(h, "Save", Star, saved, message, "save");

export const FilterButton = <M>(
  h: Html.H<M>,
  panel: string,
  open: boolean,
  message: M
) =>
  h.button
    .class("filter-button")
    .attrs({
      "aria-controls": panel,
      "aria-expanded": `${open}`,
      "aria-label": open ? "Clear filters" : "Filters",
      type: "button",
    })
    .on("click", message)
    .children(Icon(h, open ? X : ListFilter));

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

const menuId = (title: string) =>
  `${title.toLowerCase().replaceAll(" ", "-")}-menu`;

export const Popover = <M>(
  h: Html.H<M>,
  title: string,
  summary: string | false,
  body: View.Children<M, never>,
  on?: { readonly entered: M; readonly opened: M }
) => {
  const id = menuId(title);
  const pick = h.button
    .class("pick")
    .attrs({ popovertarget: id, type: "button" })
    .children(summary || title, Icon(h, ChevronDown));
  return h.div
    .class("menu", summary !== false && "on")
    .children(
      on === undefined
        ? pick
        : pick
            .on("click", on.opened)
            .on(
              "keydown",
              HtmlKeyboard.shortcuts([
                { key: "ArrowDown", message: on.entered },
              ]),
              { preventDefault: true }
            ),
      h.div.class("options").attrs({ id, popover: "auto" }).children(body)
    );
};

export const SortMenu = <M>(
  h: Html.H<M>,
  orders: readonly (readonly [value: string, name: string])[],
  value: string,
  set: (change: Change) => M
) => {
  const id = menuId("Sort");
  const name = orders.find(([order]) => order === value)?.[1];
  return h.div.class("menu").children(
    h.button
      .class("icon-button", value !== orders[0]?.[0] && "on")
      .attrs({
        "aria-label": name ? `Sort: ${name}` : "Sort",
        popovertarget: id,
        type: "button",
      })
      .children(Icon(h, ArrowDownUp)),
    h.div
      .class("options")
      .attrs({ "aria-label": "Sort", id, popover: "auto", role: "radiogroup" })
      .children(
        orders.map(([order, label], at) =>
          h.button
            .key(order)
            .attrs({
              "aria-checked": `${order === value}`,
              popovertarget: id,
              popovertargetaction: "hide",
              role: "radio",
              type: "button",
            })
            .on("click", set({ value: at === 0 ? "" : order }))
            .children(Icon(h, order === value ? CircleDot : Circle), label)
        )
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
  const first = (page - 1) * size + 1;
  const last = Math.min(total, page * size);
  return h.nav
    .class("pager")
    .attr("aria-label", "Pages")
    .children(
      TextButton(h, "Previous", go(page - 1)).disabled(page <= 1),
      h.span(
        first > last
          ? `No page ${count(page)} of ${totalled(total)}`
          : `${count(first)}–${count(last)} of ${totalled(total)}`
      ),
      TextButton(h, "Next", go(page + 1)).disabled(last >= total)
    );
};
