import { load } from "cheerio";
import type { Cheerio } from "cheerio";
import type { Element } from "domhandler";
import { Effect } from "effect";

import { fetchText } from "../http.ts";

export const webflow = Effect.fn("webflow")(function* webflow<A>(
  url: string,
  list: string,
  link: string,
  read: (row: Cheerio<Element>) => A
) {
  const rows: (A & { key: string })[] = [];
  let page: string | undefined = url;
  while (page !== undefined) {
    const $ = load(yield* fetchText(page));
    const items = $(list);
    for (const row of items.children()) {
      const href = $(row).find(link).attr("href");
      if (href !== undefined) {
        rows.push({ ...read($(row)), key: new URL(href, page).href });
      }
    }
    const next = items.parent().find("a.w-pagination-next").attr("href");
    page = next === undefined ? undefined : new URL(next, page).href;
  }
  return rows;
});
