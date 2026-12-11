import type { Workplace } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { fetchJson, maybe, paged } from "../http.ts";
import { BOARD_SLUG, incremental, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const API = "https://api.smartrecruiters.com/v1/companies";
const PAGE_SIZE = 100;
const NOT_COMPANIES = new Set(["oneclick-ui", "sr-jobs", "ui"]);

const Labelled = Schema.Struct({ label: maybe(Schema.String) });

const Listing = Schema.Struct({
  content: Schema.Array(
    Schema.Struct({
      department: maybe(Labelled),
      id: Schema.String,
      location: maybe(
        Schema.Struct({
          fullLocation: maybe(Schema.String),
          hybrid: maybe(Schema.Boolean),
          remote: maybe(Schema.Boolean),
        })
      ),
      name: Schema.String,
      releasedDate: maybe(Schema.String),
      typeOfEmployment: maybe(Labelled),
    })
  ),
  totalFound: Schema.Number,
});

const Detail = Schema.Struct({
  jobAd: maybe(
    Schema.Struct({
      sections: maybe(
        Schema.Record(
          Schema.String,
          Schema.Struct({
            text: maybe(Schema.String),
            title: maybe(Schema.String),
          })
        )
      ),
    })
  ),
  postingUrl: maybe(Schema.String),
});

type Opening = (typeof Listing.Type)["content"][number];

const workplaceOf = ({ location }: Opening): Workplace | null => {
  if (location?.remote === true) {
    return "remote";
  }
  return location?.hybrid === true ? "hybrid" : null;
};

export const smartrecruiters: AtsConnector = {
  ats: "smartrecruiters",
  find: (html) =>
    matches(
      html,
      new RegExp(
        String.raw`(?:(?:careers|jobs)\.smartrecruiters\.com|api\.smartrecruiters\.com/v1/companies)/${BOARD_SLUG}`,
        "giu"
      )
    ).filter((board) => !NOT_COMPANIES.has(board)),
  postings: incremental(
    "smartrecruiters",
    (board) =>
      paged(
        (page) =>
          fetchJson(
            `${API}/${board}/postings?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
            Listing
          ),
        ({ totalFound }) => totalFound / PAGE_SIZE
      ).pipe(Effect.map((pages) => pages.flatMap(({ content }) => content))),
    (board, opening) =>
      fetchJson(`${API}/${board}/postings/${opening.id}`, Detail).pipe(
        Effect.map((detail) => ({
          department: opening.department?.label ?? "",
          description: Object.values(detail.jobAd?.sections ?? {})
            .filter(({ text }) => text)
            .map(({ text, title }) => `<h3>${title ?? ""}</h3>${text ?? ""}`)
            .join(""),
          employment: opening.typeOfEmployment?.label ?? "",
          id: opening.id,
          locations: [unaddressed(opening.location?.fullLocation ?? "")],
          pay: [],
          postedAt: opening.releasedDate,
          title: opening.name,
          url:
            detail.postingUrl ??
            `https://jobs.smartrecruiters.com/${board}/${opening.id}`,
          workplace: workplaceOf(opening),
        }))
      )
  ),
};
