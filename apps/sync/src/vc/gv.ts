import type { CompanyStatus } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor, listedOn, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanity } from "./sanity.ts";

const Companies = Schema.Array(
  Schema.Struct({
    exit: maybe(Schema.String),
    name: Schema.String,
    website: maybe(Schema.String),
  })
);

const status = (exit: string | null | undefined): CompanyStatus | undefined => {
  if (!exit) {
    return undefined;
  }
  if (/\bAc\w*ed (?:by|in)\b/u.test(exit)) {
    return "acquired";
  }
  return listedOn(exit) ?? "acquired";
};

export const gv: VcConnector = {
  investor: investor("GV", "https://www.gv.com"),
  portfolio: Effect.gen(function* portfolio() {
    const listed = (yield* sanity(
      "v5ygm6ip",
      `*[_type=="company"]{name,website,"exit":acquiredBy}`,
      Companies
    )).map(({ exit, name, website }) => ({
      name: name.replace(/\s*\*\s*$/u, ""),
      status: status(exit),
      website: website ?? undefined,
    }));
    return withBoard(listed, yield* consider("https://jobs.gv.com", "gv"));
  }),
};
