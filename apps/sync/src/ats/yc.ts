import { Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import { capture, fetchStaying, maybe, parseJson } from "../http.ts";
import {
  BOARD_SLUG,
  incremental,
  matches,
  statedPay,
  unaddressed,
} from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const SITE = "https://www.workatastartup.com";
const PAGE_DATA = /data-page="([^"]*)"/u;

const Company = Schema.Struct({
  props: Schema.Struct({
    company: Schema.Struct({
      jobs: Schema.Array(
        Schema.Struct({
          id: Schema.Number,
          location: maybe(Schema.String),
          salaryRange: maybe(Schema.String),
          title: Schema.String,
        })
      ),
    }),
  }),
});

const Job = Schema.Struct({
  props: Schema.Struct({
    job: Schema.Struct({ descriptionHtml: maybe(Schema.String) }),
  }),
});

const pageData = <A>(url: string, schema: Schema.Codec<A, unknown>) =>
  fetchStaying(url, url, { headers: { accept: "text/html" } }).pipe(
    Effect.flatMap((html) => capture(url, html, PAGE_DATA)),
    Effect.flatMap((data) => parseJson(url, schema)(decodeHTML(data)))
  );

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const COUNTRY_CODES = /^[A-Z]{2}$|(?<=\()[A-Z]{2}(?:; [A-Z]{2})*(?=\)$)/u;
const ADDRESS = /^(?<town>.+, )?(?<region>[^,]+), (?<code>[A-Z]{2})$/u;
const REGION_CODE = /^[A-Z]{2,3}$/u;
const KNOWN_BY_REGION_CODE = new Set(["CA", "US"]);

const countryNamed = (code: string) => COUNTRY_NAMES.of(code) ?? code;

const spelledOut = (location: string) => {
  const {
    town = "",
    region = "",
    code = "",
  } = ADDRESS.exec(location)?.groups ?? {};
  const regionIsCode = REGION_CODE.test(region);
  if (town || regionIsCode) {
    const kept = !regionIsCode || KNOWN_BY_REGION_CODE.has(code);
    return `${town}${kept ? `${region}, ` : ""}${countryNamed(code)}`;
  }
  return location.replace(COUNTRY_CODES, (codes) =>
    codes.split("; ").map(countryNamed).join("; ")
  );
};

type Listed = (typeof Company.Type)["props"]["company"]["jobs"][number];

const postings = incremental(
  "yc",
  (board) =>
    pageData(`${SITE}/companies/${board}`, Company).pipe(
      Effect.map(({ props }) =>
        props.company.jobs.map((job) => ({ ...job, id: String(job.id) }))
      )
    ),
  (_board, job: Omit<Listed, "id"> & { readonly id: string }) => {
    const url = `${SITE}/jobs/${job.id}`;
    return pageData(url, Job).pipe(
      Effect.map(({ props }) => ({
        department: "",
        description: props.job.descriptionHtml ?? "",
        id: job.id,
        locations: (job.location ?? "").split(" / ").map(unaddressed),
        pay: statedPay(job.salaryRange ?? ""),
        title: job.title,
        url,
        workplace: null,
      }))
    );
  }
);

export const yc: AtsConnector = {
  ats: "yc",
  backup: true,
  find: (html) => [
    ...new Set([
      ...matches(
        html,
        new RegExp(
          String.raw`workatastartup\.com/companies/${BOARD_SLUG}`,
          "giu"
        )
      ),
      ...matches(
        html,
        new RegExp(
          String.raw`ycombinator\.com/companies/${BOARD_SLUG}/jobs\b`,
          "giu"
        )
      ),
    ]),
  ],
  postings: (board) =>
    postings(board).pipe(
      Effect.map((read) =>
        read.map((posting) => ({
          ...posting,
          locations: posting.locations.map(({ name }) =>
            unaddressed(spelledOut(name))
          ),
        }))
      )
    ),
};
