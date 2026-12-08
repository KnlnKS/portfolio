import { Effect } from "effect";

import { capture, fetchText } from "../http.ts";
import { investor, statusOf, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const PAGE = "https://baincapitalventures.com/portfolio/";
const LINKED =
  /"href":"([^"]+)","children":\["\$","span",null,\{"className":"sr-only","children":\["([^"]+)"," - ","((?!\$undefined)[^"\\]+)?/gu;
const TITLE =
  /_title","children":"([^"]+)"(?:\}\][^\]]*_stageTag","children":"([^"]+)")?/gu;
const LAST = /"last":\["(\d+)","([^"]+)"\]/u;
const PRIVATE_EQUITY = "bain-pe";

export const bainCapitalVentures: VcConnector = {
  investor: investor(
    "Bain Capital Ventures",
    "https://baincapitalventures.com"
  ),
  portfolio: Effect.gen(function* portfolio() {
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
        status: statusOf(exit),
        ...linked.get(name),
      })
    );
    return withBoard(
      listed,
      yield* consider("https://jobs.baincapitalventures.com", "bain-ventures", [
        PRIVATE_EQUITY,
      ])
    );
  }),
};
