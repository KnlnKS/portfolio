import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { investor, linkOn, statusOf, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const Cards = Schema.Struct({ htmls: Schema.String });

const status = (line: string) =>
  /\bactive$/iu.test(line) ? "active" : statusOf(line);

const FIRM = investor("Battery Ventures", "https://www.battery.com");

export const battery: VcConnector = {
  investor: FIRM,
  portfolio: Effect.gen(function* portfolio() {
    const { htmls } = yield* fetchJson(
      "https://www.battery.com/wp-admin/admin-ajax.php",
      Cards,
      { form: { action: "loadbatterycompanieswithFilter", allCompany: "1" } }
    );
    const $ = load(htmls);
    return yield* withSiteOnly(
      FIRM.slug,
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
      linkOn(".company-detail-logo a")
    );
  }),
};
