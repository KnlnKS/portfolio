import { classifyWorkplace } from "@portfolio/core/classify";
import { Effect, Schema } from "effect";

import { capture, fetchStaying, maybe, missing, parseJson } from "../http.ts";
import { placeName } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const HOSTED = "https://www.comeet.com/jobs";
const UID = String.raw`[0-9a-f]{2}\.[0-9a-f]{3}`;
const NAME = String.raw`[a-z0-9][\w.-]*`;
const POSITIONS = /COMPANY_POSITIONS_DATA\s*=\s*(\[[\s\S]*?\]);\s*\n/u;
const HOSTED_LINK = new RegExp(
  String.raw`comeet\.com?/jobs/(${NAME})/(${UID})\b`,
  "giu"
);
const DEACTIVATED = /account has been deactivated/u;
const SETUP = /COMEET\.init\(\{([\s\S]{0,2000}?)\}\)/giu;
const SET_UID = new RegExp(String.raw`"company-uid"\s*:\s*"(${UID})"`, "iu");
const SET_NAME = new RegExp(String.raw`"company-name"\s*:\s*"(${NAME})"`, "iu");

const Positions = Schema.Array(
  Schema.Struct({
    custom_fields: maybe(
      Schema.Struct({
        details: maybe(
          Schema.Array(
            Schema.Struct({
              name: maybe(Schema.String),
              value: maybe(Schema.String),
            })
          )
        ),
      })
    ),
    department: maybe(Schema.String),
    location: maybe(
      Schema.Struct({
        city: maybe(Schema.String),
        country: maybe(Schema.String),
        is_remote: maybe(Schema.Boolean),
        name: maybe(Schema.String),
        state: maybe(Schema.String),
      })
    ),
    name: Schema.String,
    uid: Schema.String,
    url_active_page: maybe(Schema.String),
    url_comeet_hosted_page: maybe(Schema.String),
    workplace_type: maybe(Schema.String),
  })
);

const boardOf = (name: string, uid: string) => `${name}/${uid}`.toLowerCase();

export const comeet: AtsConnector = {
  ats: "comeet",
  find: (html) => [
    ...new Set([
      ...Array.from(html.matchAll(HOSTED_LINK), ([, name = "", uid = ""]) =>
        boardOf(name, uid)
      ),
      ...Array.from(html.matchAll(SETUP), ([, setup = ""]) => {
        const uid = SET_UID.exec(setup)?.[1];
        const name = SET_NAME.exec(setup)?.[1];
        return uid && name ? boardOf(name, uid) : "";
      }).filter(Boolean),
    ]),
  ],
  postings: (board) => {
    const url = `${HOSTED}/${board}`;
    return fetchStaying(url, url).pipe(
      Effect.filterOrFail(
        (html) => !DEACTIVATED.test(html),
        () => missing(url, "The account is deactivated")
      ),
      Effect.flatMap((html) => capture(url, html, POSITIONS)),
      Effect.flatMap(parseJson(url, Positions)),
      Effect.map((positions) =>
        positions.map((position) => ({
          department: position.department ?? "",
          description: (position.custom_fields?.details ?? [])
            .map(({ name, value }) => `<h3>${name ?? ""}</h3>${value ?? ""}`)
            .join(""),
          id: position.uid,
          locations: [
            {
              address: placeName(
                position.location?.city,
                position.location?.state,
                position.location?.country
              ),
              name: position.location?.name ?? "",
            },
          ],
          pay: [],
          title: position.name,
          url:
            position.url_active_page ?? position.url_comeet_hosted_page ?? url,
          workplace:
            classifyWorkplace(position.workplace_type ?? "") ??
            (position.location?.is_remote ? "remote" : null),
        }))
      )
    );
  },
};
