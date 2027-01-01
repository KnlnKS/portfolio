import type { Counts } from "@portfolio/core/domain";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Head, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html, HtmlHead, HtmlKeyboard, HtmlSubscription } from "effect/ui/html";

import { dataUrl } from "../data.ts";
import {
  AppRoute,
  ListRoute,
  clearFilters,
  filtered,
  setFilter,
} from "../routes.ts";
import { Icon, focus } from "./controls.ts";

const Band = <M>(
  h: Html.H<M>,
  headline: View.Children<M, never>,
  ...rest: View.Children<M, never>
) =>
  h.section
    .class("band")
    .children(h.div.class("headline").children(headline), ...rest);

export const Heading = <M>(
  h: Html.H<M>,
  title: string,
  ...line: View.Children<M, never>
) => Band(h, [h.h1(title)], h.p.class("line").children(line));

export const Missing = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Missing",
  props: Schema.Struct({
    href: Schema.String,
    instead: Schema.String,
    title: Schema.String,
  }),
}).make({
  head: ({ props }) => [
    Head.title(props.title),
    HtmlHead.meta({ content: "noindex", name: "robots" }),
  ],
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    Heading(
      h,
      h.props.title,
      h.a.attr("href", h.props.href).children(h.props.instead)
    ),
});

export const statusOf = ({ head }: { readonly head: string }) =>
  /<meta [^>]*"noindex"/u.test(head) ? 404 : 200;

const Chip = Schema.Struct({
  filter: Schema.String,
  id: Schema.String,
  name: Schema.String,
  rest: Schema.String,
});

const ChipButton = Html.ref("ChipButton", "button");
const Filters = Html.ref("Filters", "section");

const FilterMessage = UiSchema.TaggedEnum({
  ClickedChip: { at: Schema.Int },
  ClickedClear: { byTouch: Schema.Boolean },
  PressedSlash: {},
  Typed: { value: Schema.String },
});

const Search = Html.ref("Search", "input");

export const FilterBand = Html.component({
  message: FilterMessage,
  model: Schema.Struct({}),
  name: "FilterBand",
  props: Schema.Struct({
    autofocus: Schema.Boolean,
    chips: Schema.Array(Chip),
    hint: Schema.String,
    route: ListRoute,
    title: Schema.String,
  }),
  slots: ["menus"],
}).make({
  init: () => ({}),
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      { key: "/", message: FilterMessage.PressedSlash() },
    ]),
  ],
  update: {
    ClickedChip: ($, { at }) => {
      const { chips, route } = $.props;
      const beside = chips[at + 1] ?? chips[at - 1];
      const chip = chips[at];
      return chip
        ? $.run(setFilter(route, chip.filter, chip.rest)).run(
            beside ? focus(ChipButton.at(beside.id)) : focus(Filters)
          )
        : $.model;
    },
    ClickedClear: ($, { byTouch }) => {
      const cleared = $.run(clearFilters($.props.route));
      return byTouch ? cleared : cleared.run(focus(Search));
    },
    PressedSlash: ($) => $.run(focus(Search)),
    Typed: ($, { value }) => $.run(setFilter($.props.route, "q", value)),
  },
  view: (h) => {
    const { autofocus, chips, hint, route, title } = h.props;
    const { q = "" } = route.search;
    return Band(
      h,
      [
        h.input
          .class("search")
          .ref(Search)
          .attrs({
            "aria-keyshortcuts": "/",
            "aria-label": title,
            autofocus: autofocus ? "" : undefined,
            placeholder: hint,
            type: "search",
          })
          .value(q)
          .on("input", ({ value }) => FilterMessage.Typed({ value }))
          .on(
            "keydown",
            HtmlKeyboard.shortcuts(
              q === ""
                ? []
                : [
                    {
                      key: "Escape",
                      message: FilterMessage.Typed({ value: "" }),
                      whileTyping: true,
                    },
                  ]
            ),
            { preventDefault: true }
          ),
        filtered(route) &&
          h.span.class("tips", "flush").children(
            h.button
              .class("clear-button")
              .attrs({ "aria-label": "Clear filters", type: "button" })
              .on("click", ({ pointerType }) =>
                FilterMessage.ClickedClear({
                  byTouch: pointerType === "touch",
                })
              )
              .children(Icon(h, "x"))
          ),
      ],
      h.div.class("line").children(h.slots.menus),
      chips.length > 0 &&
        h.div
          .class("line", "chips")
          .attrs({ "aria-label": "Filters in use", role: "group" })
          .children(
            chips.map(({ id, name }, at) =>
              h.button
                .key(id)
                .class("chip")
                .ref(ChipButton.at(id))
                .attrs({
                  type: "button",
                  "aria-label": `Remove filter: ${name}`,
                })
                .on("click", FilterMessage.ClickedChip({ at }))
                .children(name, Icon(h, "x"))
            )
          )
    )
      .ref(Filters)
      .attrs({ role: "search", tabindex: "-1" });
  },
});

const parameters: Readonly<Record<string, string>> = {
  investors: "inv",
  places: "loc",
  workplace: "wp",
};

export const Results = <
  M,
  A extends { readonly without: Counts },
  E,
  C extends View.Children<M>,
  S extends View.Children<M>,
>(
  h: Html.H<M>,
  result: AsyncResult.AsyncResult<A, E>,
  options: {
    readonly counted: (total: number) => string;
    readonly names: Readonly<Record<string, string>>;
    readonly route: typeof ListRoute.Type;
    readonly index: string;
    readonly list: (found: A) => C;
    readonly settings: S;
    readonly tally: (found: A) => string;
    readonly things: string;
    readonly total: (found: A) => number;
  }
) => {
  const searching = `Searching all ${options.things}…`;
  const loaded = AsyncResult.isSuccess(result) ? result.value : undefined;
  const found = loaded && options.total(loaded) > 0 ? loaded : undefined;
  const ways = Object.entries(loaded?.without ?? {})
    .map(([field, total]) => ({ filter: parameters[field] ?? field, total }))
    .toSorted((one, other) => other.total - one.total);
  const { route } = options;
  const list = AppRoute[route._tag];
  return h.div
    .class("body")
    .attrs({
      "aria-busy": `${result.waiting || AsyncResult.isInitial(result)}`,
      "data-index": dataUrl(options.index),
    })
    .children(
      h.div.class("summary").children(
        h.p
          .attr("role", AsyncResult.isFailure(result) ? "alert" : "status")
          .children(
            AsyncResult.match(result, {
              onFailure: () =>
                `The ${options.things} did not load. Reload to try again.`,
              onInitial: () => searching,
              onSuccess: () =>
                found ? options.tally(found) : `No ${options.things} match.`,
            }),
            result.waiting && h.span.class("searching").children(searching)
          ),
        h.span.class("tips", "flush", "settings").children(options.settings)
      ),
      found && options.list(found),
      loaded &&
        !found &&
        filtered(route) &&
        !result.waiting &&
        h.div.class("ways-out").children(
          ways.map(({ filter, total }) =>
            h.a
              .key(filter)
              .class("way-out")
              .attr(
                "href",
                list.href({
                  search: { ...route.search, [filter]: undefined, page: 1 },
                })
              )
              .children(
                h.span(`Without ${options.names[filter] ?? filter}`),
                " ",
                h.span.class("soft").children(options.counted(total))
              )
          ),
          h.a
            .class("way-out")
            .attr("href", list.href())
            .children(h.span("Clear all filters"))
        )
    );
};
