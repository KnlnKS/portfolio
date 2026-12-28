import { epochHour } from "@portfolio/core/domain";
import { hash32 } from "@portfolio/core/ids";
import { Clock, Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import { capture, fetchStaying, fetchText, maybe, parseJson } from "../http.ts";
import type { SourceError } from "../http.ts";
import { BOARD_SLUG, incremental, linked, unaddressed } from "./connector.ts";
import type { AtsConnector, Posting } from "./connector.ts";
import { statedPay } from "./stated-pay.ts";

const SITE = "https://www.workatastartup.com";
const PROFILES = "https://www.ycombinator.com/companies";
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

const Profile = Schema.Struct({
  props: Schema.Struct({
    jobPostings: Schema.Array(
      Schema.Struct({ createdAt: Schema.String, id: Schema.Number })
    ),
  }),
});

const pageData = Effect.fnUntraced(function* pageData<A, R>(
  url: string,
  schema: Schema.Codec<A, unknown>,
  fetched: Effect.Effect<string, SourceError, R>
) {
  const html = yield* fetched;
  const data = yield* capture(url, html, PAGE_DATA);
  return yield* parseJson(url, schema)(decodeHTML(data));
});

const listing = <A>(url: string, schema: Schema.Codec<A, unknown>) =>
  pageData(url, schema, fetchStaying(url, url, ACCEPTS_HTML));

const AGE =
  /^(?:(?<lean>about|almost|less than|over) )?(?<count>\d+|a) (?<unit>minute|hour|day|month|year)s?$/u;
const A_DAY = 24 * 60 * 60 * 1000;
const UNITS: Readonly<Record<string, number>> = {
  minute: A_DAY / 24 / 60,
  hour: A_DAY / 24,
  day: A_DAY,
  month: (A_DAY * 365) / 12,
  year: A_DAY * 365,
};
const LEANS: Readonly<Record<string, number>> = { almost: -1 / 8, over: 1 / 2 };

const millisIn = (age: string) => {
  const { lean = "", count, unit = "" } = AGE.exec(age)?.groups ?? {};
  const length = UNITS[unit];
  return length === undefined
    ? undefined
    : ((count === "a" ? 1 : Number(count)) + (LEANS[lean] ?? 0)) * length;
};

const HOURS_BETWEEN_TURNS = 24;
const DATED_WITHIN = "20 seconds";

const hasItsTurn = (board: string, now: number) =>
  (epochHour(now) + hash32(board)) % HOURS_BETWEEN_TURNS === 0;

const datedByProfile = Effect.fnUntraced(function* datedByProfile(
  board: string,
  open: readonly Posting[]
) {
  const now = yield* Clock.currentTimeMillis;
  if (
    open.every(({ postedAt }) => postedAt !== undefined) ||
    !hasItsTurn(board, now)
  ) {
    return open;
  }
  const url = `${PROFILES}/${board}/jobs`;
  const ages = yield* pageData(url, Profile, fetchText(url, ACCEPTS_HTML)).pipe(
    Effect.map(({ props }) => props.jobPostings),
    Effect.timeout(DATED_WITHIN),
    Effect.orElseSucceed(() => [])
  );
  const posted = new Map(
    ages.flatMap(({ createdAt, id }) => {
      const age = millisIn(createdAt);
      return age === undefined ? [] : [[String(id), now - age] as const];
    })
  );
  return open.map((posting) => ({
    ...posting,
    postedAt: posting.postedAt ?? posted.get(posting.id),
  }));
});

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
    listing(`${SITE}/companies/${board}`, Company).pipe(
      Effect.map(({ props }) =>
        props.company.jobs.map((job) => ({ ...job, id: String(job.id) }))
      )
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
  postings: (board) =>
    postings(board).pipe(
      Effect.flatMap((open) => datedByProfile(board, open)),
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
