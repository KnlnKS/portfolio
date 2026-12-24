import { searchable } from "@portfolio/core/text";
import { Choice, ROOT, depthsOf, markDescendants } from "@portfolio/core/tree";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlKeyboard, HtmlSubscription } from "effect/ui/html";
import { ListNavigation } from "effect/ui/kit";

import { cycled, excluding, list as listed, toggled } from "../routes.ts";
import { Icon, Logo, Pick, Popover, Tally, focus } from "./controls.ts";
import { titled } from "./format.ts";

const Option = Schema.Struct({
  ...Choice.fields,
  count: Schema.optional(Schema.Int),
  domain: Schema.optional(Schema.String),
  logo: Schema.optional(Schema.Boolean),
});
type Option = typeof Option.Type;

export const flat = (
  options: readonly Omit<Option, "parent">[],
  counts?: readonly number[]
): readonly Option[] =>
  options.map((option, at) => ({
    ...option,
    ...(counts && { count: counts[at] ?? 0 }),
    parent: ROOT,
  }));

export const named = (values: readonly string[], counts?: readonly number[]) =>
  flat(
    values.map((slug) => ({ name: titled(slug), slug })),
    counts
  );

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

export const pickedIn = (
  list: readonly Choice[],
  picked: readonly string[]
) => {
  const chosen = new Set(picked);
  return list.flatMap(({ slug }, at) => {
    const excluded = chosen.has(excluding(slug));
    return excluded || chosen.has(slug)
      ? [{ excluded, name: uniqueName(list, at) }]
      : [];
  });
};

const CHECKS = {
  excluded: "excluded",
  false: "unchecked",
  mixed: "mixed",
  true: "check",
} as const;

const checkedAt = (ticked: Uint8Array, mixed: Uint8Array, at: number) => {
  if (ticked[at] === 1) {
    return "true";
  }
  return mixed[at] === 1 ? "mixed" : "false";
};

const Excluded = <M>(h: Html.H<M>, name: string) =>
  h.s.children(h.span.class("sr-only").children("Not "), name);

const Filter = Html.ref("MenuFilter", "input");
const Item = Html.ref("MenuItem", "button");

const unfolded = (list: readonly Option[], open: ReadonlySet<string>) => {
  const parents = parentsOf(list);
  const depth = depthsOf(parents);
  const nested = new Set(parents);
  const shown = new Uint8Array(list.length);
  return list.flatMap((option, at) => {
    const above = list[option.parent];
    if (above && !(shown[option.parent] === 1 && open.has(above.slug))) {
      return [];
    }
    shown[at] = 1;
    return [{ ...option, at, depth: depth[at] ?? 0, folds: nested.has(at) }];
  });
};

const matching = (list: readonly Option[], wanted: string) =>
  list.flatMap((option, at) =>
    ` ${searchable(option.name)}`.includes(` ${wanted}`)
      ? [{ ...option, at, depth: 0, folds: false, name: uniqueName(list, at) }]
      : []
  );

const MenuMessage = UiSchema.TaggedEnum({
  ChangedPointer: { fine: Schema.Boolean },
  ClickedChoice: { at: Schema.Int },
  ClickedFold: { slug: Schema.String },
  ClickedPick: {},
  PressedArrow: { to: Schema.NullOr(Schema.String) },
  TypedFilter: { value: Schema.String },
});

const MenuEvent = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

export const Menu = Html.component({
  events: MenuEvent,
  message: MenuMessage,
  model: Schema.Struct({
    fine: Schema.Boolean,
    open: Schema.Array(Schema.String),
    text: Schema.String,
  }),
  name: "Menu",
  props: Schema.Struct({
    excludes: Schema.Boolean,
    list: Schema.Array(Option),
    live: Schema.Boolean,
    picked: Schema.Array(Schema.String),
    search: Schema.Boolean,
    title: Schema.String,
  }),
}).make({
  init: () => ({ fine: false, open: [], text: "" }),
  subscriptions: ($) => [
    $.props.search &&
      HtmlSubscription.onMediaQuery(
        "(hover: hover) and (pointer: fine)",
        (fine) => MenuMessage.ChangedPointer({ fine })
      ),
  ],
  update: {
    ChangedPointer: ($, { fine }) => $.evolve({ fine }),
    ClickedChoice: ($, { at }) => {
      const { excludes, list, picked } = $.props;
      return $.emit(
        MenuEvent.Picked({
          value: (excludes
            ? cycled(picked, list[at]?.slug ?? "")
            : toggledIn(list, picked, at)
          ).join(","),
        })
      );
    },
    ClickedFold: ($, { slug }) =>
      $.evolve({ open: toggled($.model.open, slug) }),
    ClickedPick: ($) => {
      const { list, picked } = $.props;
      const mixed = mixedIn(list, tickedIn(list, picked));
      return $.evolve({
        open: list.flatMap(({ slug }, at) => (mixed[at] === 1 ? [slug] : [])),
        text: "",
      });
    },
    PressedArrow: ($, { to }) =>
      $.run(to === null ? focus(Filter) : focus(Item.at(to))),
    TypedFilter: ($, { value }) => $.evolve({ text: value }),
  },
  view: (h, { fine, open, text }) => {
    const { list, live, picked, search, title } = h.props;
    const ticked = tickedIn(list, picked);
    const mixed = mixedIn(list, ticked);
    const opened = new Set(open);
    const wanted = searchable(text);
    const rows =
      wanted === "" ? unfolded(list, opened) : matching(list, wanted);
    const chosen = new Set(picked);
    const names = pickedIn(list, picked).map(({ excluded, name }) =>
      excluded ? Excluded(h, name) : name
    );
    const label =
      names.length > 2
        ? [`${title}: ${names.length}`]
        : names.flatMap((name, at) => (at === 0 ? [name] : [", ", name]));
    const stops = [...(search ? [null] : []), ...rows.map(({ slug }) => slug)];
    const [first] = rows;
    const moved = (from: string) => (event: Html.KeyPayload) => {
      const to = ListNavigation.isKey(event)
        ? ListNavigation.target(event.key, {
            at: stops.indexOf(from),
            last: stops.length - 1,
          })
        : undefined;
      return to === undefined
        ? undefined
        : MenuMessage.PressedArrow({ to: stops[to] ?? null });
    };
    return Popover(
      h,
      title,
      names.length > 0,
      Pick(h, ...(label.length > 0 ? label : [title]))
        .on("click", MenuMessage.ClickedPick())
        .on(
          "keydown",
          HtmlKeyboard.shortcuts([
            {
              key: "ArrowDown",
              message: MenuMessage.PressedArrow({ to: stops[0] ?? null }),
            },
          ]),
          { preventDefault: true }
        ),
      live
        ? [
            search &&
              h.input
                .class("filter")
                .ref(Filter)
                .attrs({
                  "aria-label": `Filter the ${title.toLowerCase()} list`,
                  autofocus: fine ? "" : undefined,
                  placeholder: "Filter",
                  type: "search",
                })
                .value(text)
                .on("input", ({ value }) => MenuMessage.TypedFilter({ value }))
                .on(
                  "keydown",
                  HtmlKeyboard.shortcuts([
                    {
                      key: "ArrowDown",
                      message: MenuMessage.PressedArrow({
                        to: stops[1] ?? null,
                      }),
                      whileTyping: true,
                    },
                    ...(wanted !== "" && first
                      ? [
                          {
                            key: "Enter",
                            message: MenuMessage.ClickedChoice({
                              at: first.at,
                            }),
                            whileTyping: true,
                          },
                        ]
                      : []),
                  ]),
                  { preventDefault: true }
                ),
            first === undefined &&
              h.p.class("none").children("Nothing matches"),
            ...rows.map(
              ({ at, count: left, depth, domain, folds, logo, name, slug }) => {
                const checked = chosen.has(excluding(slug))
                  ? "excluded"
                  : checkedAt(ticked, mixed, at);
                return h.div
                  .key(slug)
                  .class(
                    "choice",
                    ticked[at] === 1 && !chosen.has(slug) && "implied"
                  )
                  .attr("data-depth", `${depth}`)
                  .children(
                    h.button
                      .ref(Item.at(slug))
                      .attrs({
                        "aria-checked":
                          checked === "excluded" ? "false" : checked,
                        role: "checkbox",
                        type: "button",
                      })
                      .on("click", MenuMessage.ClickedChoice({ at }))
                      .on("keydown", moved(slug), { preventDefault: true })
                      .children(
                        Icon(h, CHECKS[checked]),
                        domain !== undefined &&
                          Logo(h, { domain, logo: logo === true, name }, 24),
                        checked === "excluded" ? Excluded(h, name) : name,
                        left !== undefined &&
                          checked !== "excluded" &&
                          Tally(h, left)
                      ),
                    folds &&
                      h.button
                        .class("fold")
                        .attrs({
                          "aria-expanded": `${opened.has(slug)}`,
                          "aria-label": `Inside ${name}`,
                          type: "button",
                        })
                        .on("click", MenuMessage.ClickedFold({ slug }))
                        .children(Icon(h, "chevron"))
                  );
              }
            ),
          ]
        : []
    );
  },
});

export const menusFor =
  <M, N extends string>(
    h: Html.H<M>,
    picks: Readonly<Partial<Record<N, string | undefined>>>,
    set: (name: N) => (change: { readonly value: string }) => M,
    live: boolean
  ) =>
  (
    name: N,
    title: string,
    list: readonly Option[],
    { excludes = false, search = false } = {}
  ) =>
    Menu(h, {
      key: name,
      onEmit: set(name),
      props: {
        excludes,
        list,
        live,
        picked: listed(picks[name]),
        search,
        title,
      },
    });
