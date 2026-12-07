import type { CompanyStatus } from "@portfolio/core/domain";
import { Effect } from "effect";

import { capture, fetchText } from "../http.ts";
import { investor, withStatus } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const PAGE = "https://baincapitalventures.com/portfolio/";
// The list arrives as serialized React elements. A company with a website
// links to it under the label "Name - what it does"; every company has a title,
// and one that exited a tag beside it saying how.
const LINKED =
  /"href":"([^"]+)","children":\["\$","span",null,\{"className":"sr-only","children":\["([^"]+)"," - ","((?!\$undefined)[^"\\]+)?/gu;
const TITLE =
  /_title","children":"([^"]+)"(?:\}\][^\]]*_stageTag","children":"([^"]+)")?/gu;
const STATUS: Record<string, CompanyStatus> = {
  Acquired: "acquired",
  IPO: "public",
};
const LAST = /"last":\["(\d+)","([^"]+)"\]/u;

export const bainCapitalVentures: VcConnector = {
  investor: investor(
    "Bain Capital Ventures",
    "https://baincapitalventures.com"
  ),
  portfolio: Effect.gen(function* portfolio() {
    // The page shows nine companies and loads nine more at a time through a
    // server action, whose id changes with every site deploy.
    const action = yield* capture(
      PAGE,
      yield* fetchText(PAGE),
      /\\"id\\":\\"([0-9a-f]+)\\",\\"bound\\"/u
    );
    let flight = "";
    let cursor: string[] | undefined;
    do {
      const nine = yield* fetchText(PAGE, {
        body: [{}, "list", cursor ?? null],
        headers: { "next-action": action },
      });
      flight += nine;
      cursor = LAST.exec(nine)?.slice(1);
    } while (cursor);
    const linked = new Map(
      Array.from(flight.matchAll(LINKED), ([, website, name, description]) => [
        name,
        // Some link to the firm's own write-up instead of the company.
        {
          description,
          website: website?.includes("/insight/") ? undefined : website,
        },
      ])
    );
    const listed = Array.from(
      flight.matchAll(TITLE),
      ([, name = "", exit = ""]) => ({
        name,
        status: STATUS[exit],
        ...linked.get(name),
      })
    );
    return withStatus(
      [
        ...listed,
        ...(yield* consider(
          "https://jobs.baincapitalventures.com",
          "bain-ventures"
        )),
      ],
      listed
    );
  }),
};
