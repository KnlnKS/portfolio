import type { Html } from "effect/ui/html";

import { count } from "./format.ts";

interface Change {
  readonly value: string;
}

export type Options = readonly (readonly [value: string, name: string])[];

const field = <M>(
  h: Html.H<M>,
  kind: "search" | "suggest",
  title: string,
  hint: string,
  value: string | undefined,
  set: (change: Change) => M
) =>
  h.input
    .class(kind)
    .attrs({ "aria-label": title, placeholder: hint, type: "search" })
    .value(value ?? "")
    .on("input", set);

export const SearchField = <M>(
  h: Html.H<M>,
  title: string,
  value: string | undefined,
  set: (change: Change) => M,
  hint = title
) => field(h, "search", title, hint, value, set);

export const SuggestField = <M>(
  h: Html.H<M>,
  title: string,
  hint: string,
  suggestions: readonly string[],
  value: string | undefined,
  set: (change: Change) => M
) => {
  const id = `${title.toLowerCase()}-suggestions`;
  return [
    field(h, "suggest", title, hint, value, set).attr("list", id),
    h.datalist
      .id(id)
      .children(
        suggestions.map((suggestion) =>
          h.option.key(suggestion).attr("value", suggestion)
        )
      ),
  ];
};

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
  TextButton(h, saved ? "Saved" : "Save", message, "save", saved && "on").attr(
    "aria-pressed",
    `${saved}`
  );

export const Check = <M>(
  h: Html.H<M>,
  title: string,
  value: string | undefined,
  set: (change: Change) => M
) =>
  h.label.class("check", value && "on").children(
    h.input
      .attr("type", "checkbox")
      .checked(Boolean(value))
      .on("change", ({ checked }) => set({ value: checked ? "1" : "" })),
    title
  );

export const Select = <M>(
  h: Html.H<M>,
  title: string,
  options: Options,
  value: string | undefined,
  set: (change: Change) => M
) =>
  h.select
    .class("pick", value && "on")
    .attr("aria-label", title)
    .value(value ?? "")
    .on("change", set)
    .children(
      options.map(([option, name]) =>
        h.option.key(option).attr("value", option).children(name)
      )
    );

export const Menu = <M>(
  h: Html.H<M>,
  title: string,
  options: Options,
  selected: readonly string[],
  toggle: (option: string) => M
) => {
  const names = options.flatMap(([option, name]) =>
    selected.includes(option) ? [name] : []
  );
  const id = `${title.toLowerCase()}-menu`;
  return h.div.class("menu", names.length > 0 && "on").children(
    h.button
      .class("pick")
      .attrs({ popovertarget: id, type: "button" })
      .children(
        names.length > 2
          ? `${title}: ${names.length}`
          : names.join(", ") || title
      ),
    h.div
      .class("options")
      .attrs({ id, popover: "auto" })
      .children(
        options.map(([option, name]) =>
          h.label
            .key(option)
            .children(
              h.input
                .attr("type", "checkbox")
                .checked(selected.includes(option))
                .on("change", toggle(option)),
              name
            )
        )
      )
  );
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
