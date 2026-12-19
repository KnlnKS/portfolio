import type { CompanyRef } from "@portfolio/core/domain";
import { logoPath } from "@portfolio/core/snapshot";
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
  BriefcaseBusiness,
  ChevronDown,
  Circle,
  CircleDot,
  ExternalLink as ExternalIcon,
  Eye,
  EyeOff,
  Square,
  SquareCheck,
  SquareMinus,
  SquareX,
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

const ICONS = {
  briefcase: BriefcaseBusiness,
  check: SquareCheck,
  chevron: ChevronDown,
  circle: Circle,
  dot: CircleDot,
  excluded: SquareX,
  external: ExternalIcon,
  eye: Eye,
  hide: EyeOff,
  mixed: SquareMinus,
  sort: ArrowDownUp,
  star: Star,
  unchecked: Square,
  x: X,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

export const IconSprite = <M>(h: Html.H<M>) =>
  h.svg
    .class("sprite")
    .attr("aria-hidden", "true")
    .children(
      Object.entries(ICONS).map(([name, node]) =>
        h.symbol
          .attrs({ id: `icon-${name}`, viewBox: "0 0 24 24" })
          .children(
            node.flatMap(([tag, attrs]) =>
              isShape(tag) ? [h[tag].attrs(written(attrs))] : []
            )
          )
      )
    );

export const Icon = <M>(h: Html.H<M>, name: IconName) =>
  h.svg
    .class("icon")
    .attr("aria-hidden", "true")
    .children(h.use.attr("href", `#icon-${name}`));

export const IconToggle = <M>(
  h: Html.H<M>,
  label: string,
  icon: IconName,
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
  { domain, logo, name }: Pick<CompanyRef, "domain" | "logo" | "name">,
  size: 24 | 32 | 48 | 64
) =>
  logo
    ? h.img.class("logo").attrs({
        alt: "",
        decoding: "async",
        fetchpriority: "low",
        height: `${size}`,
        loading: "lazy",
        src: `/${logoPath(domain)}`,
        width: `${size}`,
      })
    : h.span
        .class("logo", "monogram")
        .attrs({ "aria-hidden": "true", "data-initial": name.charAt(0) })
        .style({ "--size": `${size}px` });

export const ExternalLink = <M>(
  h: Html.H<M>,
  href: string,
  text: string,
  ...kinds: readonly string[]
) =>
  h.a
    .class("external", ...kinds)
    .attrs({ href, rel: "noopener", target: "_blank" })
    .children(h.span(text), Icon(h, "external"));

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
  IconToggle(h, saved ? "Unsave" : "Save", "star", saved, message, "save");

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

type Button<M> = ReturnType<Html.H<M>["button"]["class"]>;

export const Pick = <M>(h: Html.H<M>, ...label: View.Children<M, never>) =>
  h.button
    .class("pick")
    .children(h.span.children(...label), Icon(h, "chevron"));

const menuId = (title: string) =>
  `${title.toLowerCase().replaceAll(" ", "-")}-menu`;

export const Popover = <M>(
  h: Html.H<M>,
  title: string,
  lit: boolean,
  trigger: Button<M>,
  body: View.Children<M, never>
) => {
  const id = menuId(title);
  return h.div
    .class("menu", lit && "on")
    .children(
      trigger.attrs({ popovertarget: id, type: "button" }),
      h.div.class("options").attrs({ id, popover: "auto" }).children(body)
    );
};

export const SortMenu = <M, A extends string>(
  h: Html.H<M>,
  names: Readonly<Record<A, string>>,
  orders: readonly A[],
  value: A,
  fallback: A,
  set: (change: Change) => M
) => {
  const name = (order: A): string => names[order];
  return Popover(
    h,
    "Sort",
    value !== fallback,
    h.button
      .class("icon-button")
      .attr("aria-label", `Sort: ${name(value)}`)
      .children(Icon(h, "sort")),
    [
      h.div.attrs({ "aria-label": "Sort", role: "radiogroup" }).children(
        orders.map((order) =>
          h.button
            .key(order)
            .attrs({
              "aria-checked": `${order === value}`,
              popovertarget: menuId("Sort"),
              popovertargetaction: "hide",
              role: "radio",
              type: "button",
            })
            .on("click", set({ value: order === fallback ? "" : order }))
            .children(Icon(h, order === value ? "dot" : "circle"), name(order))
        )
      ),
    ]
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
  return Popover(h, title, at > 0, Pick(h, at > 0 ? name : title), [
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
