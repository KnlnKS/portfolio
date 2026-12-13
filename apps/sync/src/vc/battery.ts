import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import {
  exitIn,
  investor,
  lookedUp,
  profileOn,
  statusOf,
  text,
  withBoard,
} from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const Cards = Schema.Struct({ htmls: Schema.String });
const EXIT_NOTES = /<br\s*\/?>/u;

const status = (line: string) =>
  statusOf(line.split(";").at(-1)) ?? exitIn(line);

const listed = fetchJson(
  "https://www.battery.com/wp-admin/admin-ajax.php",
  Cards,
  {
    form: { action: "loadbatterycompanieswithFilter", allCompany: "1" },
  }
).pipe(
  Effect.map(({ htmls }) => {
    const $ = load(htmls);
    return $("a.inv-logo-card")
      .toArray()
      .map((card) => ({
        key: $(card).attr("href") ?? "",
        name: $(card).find("img").attr("alt") ?? "",
        status: status($(card).find(".logo-meta div").contents().last().text()),
      }));
  })
);

const firm = investor("Battery Ventures", "https://www.battery.com");

export const battery: VcConnector = {
  investor: firm,
  portfolio: withBoard(
    lookedUp(
      firm,
      listed,
      profileOn(".company-detail-logo a", ($) =>
        text($(".comp-writeup").html()?.split(EXIT_NOTES)[0] ?? "")
      )
    ),
    getro(59_492)
  ),
};
