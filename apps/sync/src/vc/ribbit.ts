import { Effect } from "effect";

import { capture, fetchText } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.ribbitcap.com";
const PAGE = `${SITE}/rebels`;

export const ribbit: VcConnector = {
  investor: investor("Ribbit Capital", SITE),
  portfolio: Effect.gen(function* portfolio() {
    // The companies are an array literal in the page's script, which is
    // republished under a new hashed name on every site deploy.
    const script = yield* capture(
      PAGE,
      yield* fetchText(PAGE),
      /(static\/chunks\/app\/rebels\/page-[a-f0-9]+\.js)/u
    );
    const source = yield* fetchText(`${SITE}/_next/${script}`);
    return Array.from(
      source.matchAll(
        /\{name:"([^"]+)",founderNames:\[[^\]]*\],companyUrl:(?:"([^"]+)"|null)/gu
      ),
      ([, name = "", website]) => ({ name, website })
    );
  }),
};
