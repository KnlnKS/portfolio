import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Head, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { ListRoute, clearFilters, filtered } from "../routes.ts";
import { Icon } from "./controls.ts";

export const Band = <M>(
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

const FilterMessage = UiSchema.TaggedEnum({ ClickedClear: {} });

export const FilterBand = Html.component({
  message: FilterMessage,
  model: Schema.Struct({}),
  name: "FilterBand",
  props: Schema.Struct({ route: ListRoute }),
  slots: ["search", "menus", "settings"],
}).make({
  init: () => ({}),
  update: {
    ClickedClear: ($) => $.run(clearFilters($.props.route)),
  },
  view: (h) =>
    Band(
      h,
      [
        h.slots.search,
        filtered(h.props.route) &&
          h.span
            .class("tips", "flush")
            .children(
              h.button
                .class("clear-button")
                .attrs({ "aria-label": "Clear filters", type: "button" })
                .on("click", FilterMessage.ClickedClear())
                .children(Icon(h, "x"))
            ),
      ],
      h.div
        .class("filters")
        .children(
          h.div.class("line").children(h.slots.menus),
          h.span.class("tips", "flush", "settings").children(h.slots.settings)
        )
    ).attr("role", "search"),
});

export const Results = <M, A, E, C extends View.Children<M>>(
  h: Html.H<M>,
  result: AsyncResult.AsyncResult<A, E>,
  options: {
    readonly list: (found: A) => C;
    readonly tally: (found: A) => string;
    readonly things: string;
    readonly total: (found: A) => number;
  }
) => {
  const found =
    AsyncResult.isSuccess(result) && options.total(result.value) > 0
      ? result.value
      : undefined;
  return h.div
    .class("body")
    .attr("aria-busy", `${result.waiting}`)
    .children(
      h.p
        .class("summary", found !== undefined && "sr-only")
        .attr("role", AsyncResult.isFailure(result) ? "alert" : "status")
        .children(
          AsyncResult.match(result, {
            onFailure: () =>
              `The ${options.things} did not load. Reload to try again.`,
            onInitial: () => `Loading ${options.things}`,
            onSuccess: () =>
              found
                ? options.tally(found)
                : `No ${options.things} match. Try fewer words or fewer filters.`,
          })
        ),
      found && options.list(found)
    );
};
