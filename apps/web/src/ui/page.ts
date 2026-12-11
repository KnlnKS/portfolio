import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Router, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ListFilter, X } from "lucide";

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

const FilterMessage = UiSchema.TaggedEnum({
  ClickedFilters: {},
  Navigated: { filtering: Schema.Boolean },
});

export const FilterBand = Html.component({
  message: FilterMessage,
  model: Schema.Struct({ open: Schema.Boolean }),
  name: "FilterBand",
  props: Schema.Struct({ route: ListRoute }),
  slots: ["search", "menus", "settings"],
}).make({
  init: ($) => ({ open: filtered($.props.route) }),
  subscriptions: ({ props }) => [
    Router.subscription(ListRoute, props.route, (route) =>
      FilterMessage.Navigated({ filtering: filtered(route) })
    ),
  ],
  update: {
    ClickedFilters: ($) =>
      $.model.open
        ? $.evolve({ open: false }).run(clearFilters($.props.route))
        : $.evolve({ open: true }),
    Navigated: ($, { filtering }) =>
      $.evolve({ open: $.model.open || filtering }),
  },
  view: (h, { open }) =>
    Band(
      h,
      [
        h.slots.search,
        h.span.class("tips").children(
          h.button
            .class("filter-button")
            .attrs({
              "aria-controls": "filters",
              "aria-expanded": `${open}`,
              "aria-label": open ? "Clear filters" : "Filters",
              type: "button",
            })
            .on("click", FilterMessage.ClickedFilters())
            .children(Icon(h, open ? X : ListFilter))
        ),
      ],
      h.div
        .class("filters")
        .id("filters")
        .attr("hidden", open ? undefined : "")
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
