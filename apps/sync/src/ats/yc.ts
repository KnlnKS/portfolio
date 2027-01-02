import { Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import { capture, fetchStaying, maybe, parseJson } from "../http.ts";
import { hasOpening } from "../openings.ts";
import { BOARD_SLUG, incremental, linked, unaddressed } from "./connector.ts";
import type { AtsConnector, Location } from "./connector.ts";
import { statedPay } from "./stated-pay.ts";

const SITE = "https://www.workatastartup.com";
const ACCEPTS_HTML = { headers: { accept: "text/html" } };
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

const htmlAt = (url: string) => fetchStaying(url, url, ACCEPTS_HTML);

const listing = Effect.fnUntraced(function* listing<A>(
  url: string,
  schema: Schema.Codec<A, unknown>
) {
  const html = yield* htmlAt(url);
  const data = yield* capture(url, html, PAGE_DATA);
  return yield* parseJson(url, schema)(decodeHTML(data));
});

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const REMOTE = /^Remote \((.+)\)$/u;
const ADDRESS = /^(?<town>.+, )?(?<region>[^,]+), (?<code>[A-Z]{2})$/u;
const REGION_CODE = /^[A-Z]{2,3}$/u;
const KNOWN_BY_REGION_CODE = new Set(["CA", "US"]);

const countryNamed = (code: string) => COUNTRY_NAMES.of(code) ?? code;

const spelledOut = (location: string, remote = false) => {
  const {
    town = "",
    region = "",
    code = "",
  } = ADDRESS.exec(location)?.groups ?? {};
  const regionIsCode = REGION_CODE.test(region);
  if (town || regionIsCode || (remote && code)) {
    const kept = !regionIsCode || KNOWN_BY_REGION_CODE.has(code);
    return `${town}${kept ? `${region}, ` : ""}${countryNamed(code)}`;
  }
  return /^[A-Z]{2}$/u.test(location) ? countryNamed(location) : location;
};

const locationOf = ({ name }: Location) => {
  const list = REMOTE.exec(name)?.[1];
  return unaddressed(
    list
      ? `Remote (${list
          .split("; ")
          .map((part) => spelledOut(part, true))
          .join("; ")})`
      : spelledOut(name)
  );
};

type Listed = (typeof Company.Type)["props"]["company"]["jobs"][number];

const jobs = (board: string) =>
  Effect.map(
    listing(`${SITE}/companies/${board}`, Company),
    ({ props }) => props.company.jobs
  );

const postings = incremental(
  "yc",
  (board) =>
    Effect.map(jobs(board), (listed) =>
      listed.map((job) => ({ ...job, id: String(job.id) }))
    ),
  (_board, job: Omit<Listed, "id"> & { readonly id: string }) => {
    const url = `${SITE}/jobs/${job.id}`;
    return listing(url, Job).pipe(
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
  find: linked(
    String.raw`workatastartup\.com/companies/${BOARD_SLUG}`,
    String.raw`ycombinator\.com/companies/${BOARD_SLUG}/jobs\b`
  ),
  hiring: (board) => Effect.map(jobs(board), hasOpening),
  postings: (board) =>
    Effect.map(postings(board), (rows) =>
      rows.map((job) => ({ ...job, locations: job.locations.map(locationOf) }))
    ),
};
