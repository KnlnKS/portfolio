import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";
import { Effect } from "effect";
import { decodeHTML } from "entities";

import { fetchText } from "../http.ts";
import { incremental, linked, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { statedPay } from "./stated-pay.ts";

const SITE = "https://recruitingbypaycor.com/career";
const JOB = /JobIntroduction\.action\?clientId=\w+&id=(\w+)/gu;

export const paycor: AtsConnector = {
  ats: "paycor",
  find: linked(
    String.raw`recruitingbypaycor\.com/career/\w+\.action\?clientId=(\w+)`
  ),
  postings: incremental(
    "paycor",
    (board) =>
      Effect.map(
        fetchText(`${SITE}/CareerHome.action?clientId=${board}`),
        (html) => matches(decodeHTML(html), JOB).map((id) => ({ id }))
      ),
    Effect.fnUntraced(function* detail(board, { id }) {
      const url = `${SITE}/JobIntroduction.action?clientId=${board}&id=${id}`;
      const $ = load(yield* fetchText(url));
      const said = (part: string) =>
        oneLine($(`#gnewtonJob${part}`).text()).replace(/^[\w ]+: /u, "");
      return {
        department: "",
        description: $("#gnewtonJobDescriptionText").html() ?? "",
        id,
        locations: [unaddressed(said("LocationInfo"))],
        pay: statedPay(said("PayRange").replace(" per ", "/")),
        title: said("Position"),
        url,
        workplace: null,
      };
    })
  ),
};
