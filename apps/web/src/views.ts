import { PAGE_SIZE } from "@portfolio/core/domain";
import type { JobRow } from "@portfolio/core/domain";
import type { Html } from "effect/ui/html";

import { AppRoute, list } from "./routes.ts";

export const titled = (value: string) =>
  value === "onsite"
    ? "On-site"
    : `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;

// A fixed locale keeps server and browser output identical.
export const count = (value: number) => value.toLocaleString("en-US");

export const toggled = (keys: readonly string[], key: string) =>
  keys.includes(key) ? keys.filter((kept) => kept !== key) : [...keys, key];

const age = (days: number) => {
  if (days === 0) {
    return "today";
  }
  return days < 60 ? `${days}d` : `${Math.floor(days / 30)}mo`;
};

export const Favicon = <M>(h: Html.H<M>, domain: string) =>
  h.img.class("favicon").attrs({
    alt: "",
    height: "16",
    loading: "lazy",
    src: `https://www.google.com/s2/favicons?sz=32&domain=${domain}`,
    width: "16",
  });

export const Star = <M>(h: Html.H<M>, saved: boolean, message: M) =>
  h.button
    .class("star", saved && "on")
    .attrs({
      "aria-label": saved ? "Remove from saved" : "Save",
      "aria-pressed": `${saved}`,
      type: "button",
    })
    .on("click", message)
    .children(saved ? "★" : "☆");

export const JobList = <M>(
  h: Html.H<M>,
  options: {
    readonly onHide?: (key: string) => M;
    readonly onSave: (key: string) => M;
    readonly rows: readonly JobRow[];
    readonly saved: readonly string[];
  }
) =>
  h.ol.class("rows").children(
    options.rows.map((row) =>
      h.li
        .key(row.key)
        .class("row")
        .children(
          Favicon(h, row.company.domain),
          h.a
            .class("title")
            .attr("href", AppRoute.Job.href({ params: { key: row.key } }))
            .children(row.title),
          h.span.class("company").children(row.company.name),
          h.span.class("where").children(
            [
              // "Remote · Remote - US" says it twice.
              row.workplace &&
                !row.location.toLowerCase().startsWith(row.workplace) &&
                titled(row.workplace),
              row.location,
            ]
              .filter(Boolean)
              .join(" · ")
          ),
          h.span.class("pay").children(row.salary),
          h.span.class("age").children(age(row.age)),
          Star(h, options.saved.includes(row.key), options.onSave(row.key)),
          options.onHide &&
            h.button
              .class("hide")
              .attrs({ "aria-label": "Hide this job", type: "button" })
              .on("click", options.onHide(row.key))
              .children("×")
        )
    )
  );

export const Pager = <M>(
  h: Html.H<M>,
  page: number,
  total: number,
  go: (page: number) => M
) => {
  const first = (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(total, page * PAGE_SIZE);
  return h.nav
    .class("pager")
    .attr("aria-label", "Pages")
    .children(
      h.button
        .attr("type", "button")
        .disabled(page <= 1)
        .on("click", go(page - 1))
        .children("← Newer"),
      h.span(
        total === 0 ? "" : `${count(first)}–${count(last)} of ${count(total)}`
      ),
      h.button
        .attr("type", "button")
        .disabled(last >= total)
        .on("click", go(page + 1))
        .children("Older →")
    );
};

interface Change {
  readonly value: string;
}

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

/** A dropdown of checkboxes; native `<details>` keeps it script-free. */
export const Menu = <M>(
  h: Html.H<M>,
  title: string,
  options: readonly (readonly [value: string, name: string])[],
  value: string | undefined,
  set: (change: Change) => M
) => {
  const selected = list(value);
  return h.details
    .class("menu", selected.length > 0 && "on")
    .attr("name", "filter")
    .children(
      h.summary(selected.length > 0 ? `${title} · ${selected.length}` : title),
      h.div.class("options").children(
        options.map(([option, name]) =>
          h.label.key(option).children(
            h.input
              .attr("type", "checkbox")
              .checked(selected.includes(option))
              .on(
                "change",
                set({ value: toggled(selected, option).join(",") })
              ),
            name
          )
        )
      )
    );
};
