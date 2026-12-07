import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson, fetchText } from "../http.ts";
import { investor, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const Cards = Schema.Struct({ htmls: Schema.String });

// A card's last line is free text: "Active", "NASDAQ: AFRM", "Acquired by
// Intel", "Aquired by Adobe", "Acquired by Meta; Active", "Private", "Exited".
const status = (line: string) => {
  if (/\bactive$|^private$/iu.test(line)) {
    return "active";
  }
  if (/ac?quired|merged/iu.test(line)) {
    return "acquired";
  }
  return /^[A-Z]+: /u.test(line) ? "public" : undefined;
};

const website = (page: string) =>
  fetchText(page).pipe(
    Effect.map((html) => load(html)(".company-detail-logo a").attr("href"))
  );

export const battery: VcConnector = {
  investor: investor("Battery Ventures", "https://www.battery.com"),
  portfolio: Effect.gen(function* portfolio() {
    const { htmls } = yield* fetchJson(
      "https://www.battery.com/wp-admin/admin-ajax.php",
      Cards,
      { form: { action: "loadbatterycompanieswithFilter", allCompany: "1" } }
    );
    const $ = load(htmls);
    return yield* withSiteOnly(
      "battery",
      yield* getro(59_492),
      $("a.inv-logo-card")
        .toArray()
        .map((card) => ({
          key: $(card).attr("href") ?? "",
          name: $(card).find("img").attr("alt") ?? "",
          status: status(
            $(card).find(".logo-meta div").contents().last().text().trim()
          ),
        })),
      website
    );
  }),
};
