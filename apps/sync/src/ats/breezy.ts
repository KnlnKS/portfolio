import type { Workplace } from "@portfolio/core/domain";
import { CURRENCY_SYMBOLS } from "@portfolio/core/salary";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJsonCached, maybe } from "../http.ts";
import { annual, matches, placeName, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const NOT_COMPANIES = new Set(["api", "app", "assets", "attachments", "www"]);

const CURRENCIES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Object.entries(CURRENCY_SYMBOLS).map(([code, symbol]) => [symbol, code])
  ),
  A$: "AUD",
  C$: "CAD",
};

const SALARY =
  /([^\d\s,.]{1,3})\s?([\d,.]+)\+?(?:\s*[–-]\s*[^\d\s,.]{0,3}\s?([\d,.]+))?\s*(?:\/\s*(\w+))?/u;

const Named = Schema.Struct({ name: maybe(Schema.String) });

const Place = Schema.Struct({
  city: maybe(Schema.String),
  country: maybe(Named),
  is_remote: maybe(Schema.Boolean),
  name: maybe(Schema.String),
  remote_details: maybe(Schema.Struct({ value: maybe(Schema.String) })),
  state: maybe(Named),
});

const Positions = Schema.Array(
  Schema.Struct({
    department: maybe(Schema.String),
    description: maybe(Schema.String),
    id: Schema.String,
    location: maybe(Place),
    locations: maybe(Schema.Array(Place)),
    name: Schema.String,
    published_date: maybe(Schema.String),
    salary: maybe(Schema.String),
    type: maybe(Named),
    url: Schema.String,
  })
);

type Spot = typeof Place.Type;

const amount = (text: string | undefined) =>
  text === undefined ? null : Number(text.replaceAll(",", ""));

const payOf = (salary: string) => {
  const [, symbol = "", low, high, period] = SALARY.exec(salary) ?? [];
  const currency =
    CURRENCIES[symbol] ?? (/^[A-Z]{3}$/u.test(symbol) ? symbol : null);
  return Arr.fromNullishOr(
    annual(amount(low), amount(high), currency, period ?? "")
  );
};

const nameOf = ({ city, country, name, state }: Spot) =>
  placeName(city, state?.name, country?.name) || (name ?? "");

const workplaceOf = (spot: Spot | undefined): Workplace | null => {
  const arranged = spot?.remote_details?.value ?? "";
  if (arranged.startsWith("hybrid")) {
    return "hybrid";
  }
  return arranged.startsWith("remote") || spot?.is_remote === true
    ? "remote"
    : null;
};

export const breezy: AtsConnector = {
  ats: "breezy",
  find: (html) =>
    matches(html, /(?<![\w.-])([a-z0-9][\w-]*)\.breezy\.hr\b/giu).filter(
      (board) => !NOT_COMPANIES.has(board)
    ),
  postings: (board) =>
    fetchJsonCached(
      `https://${board}.breezy.hr/json?verbose=true`,
      Positions
    ).pipe(
      Effect.map((positions) =>
        positions.map((position) => ({
          department: position.department ?? "",
          description: position.description ?? "",
          employment: position.type?.name ?? "",
          id: position.id,
          locations: (position.locations?.length
            ? position.locations
            : Arr.fromNullishOr(position.location)
          ).map((spot) => unaddressed(nameOf(spot))),
          pay: payOf(position.salary ?? ""),
          postedAt: position.published_date,
          title: position.name,
          url: position.url,
          workplace: workplaceOf(position.location),
        }))
      )
    ),
};
