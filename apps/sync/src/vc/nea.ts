import { Effect, Schema } from "effect";

import { inlined, maybe } from "../http.ts";
import {
  LINKED_DATA,
  exitIn,
  investor,
  lookedUp,
  statusOf,
} from "./connector.ts";
import type { Profile, VcConnector } from "./connector.ts";

const SITE = "https://www.nea.com";

const Organization = Schema.Struct({
  "@type": Schema.Literal("Organization"),
  description: maybe(Schema.String),
  url: maybe(Schema.String),
});

const Portfolio = Schema.Struct({
  itemListElement: Schema.Array(
    Schema.Struct({
      item: Schema.Struct({
        description: maybe(Schema.String),
        name: Schema.String,
        url: Schema.String,
      }),
    })
  ),
});

export const neaStatus = (line = "") => exitIn(line) ?? statusOf(line);

const listed = inlined(`${SITE}/portfolio`, LINKED_DATA, Portfolio).pipe(
  Effect.map(({ itemListElement }) =>
    itemListElement.map(({ item: { description, name, url } }) => ({
      key: url,
      name,
      status: neaStatus(description),
    }))
  )
);

const profile = (page: string) =>
  inlined(page, LINKED_DATA, Organization).pipe(
    Effect.map(({ description, url }): Profile => ({
      description,
      website: url,
    }))
  );

const firm = investor("NEA", SITE);

export const nea: VcConnector = {
  investor: firm,
  portfolio: lookedUp(firm, listed, profile),
};
