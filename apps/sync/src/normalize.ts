import {
  classifyFunction,
  classifyLevel,
  classifyWorkplace,
} from "@portfolio/core/classify";
import { epochDay } from "@portfolio/core/domain";
import type { CompanyRef, JobDetail } from "@portfolio/core/domain";
import { hash32, jobKey } from "@portfolio/core/ids";
import type { IndexedJob } from "@portfolio/core/jobs";
import { formatSalary } from "@portfolio/core/salary";
import { DateTime, Option } from "effect";

import type { Posting } from "./ats/connector.ts";
import type { BoardRef } from "./ats/detect.ts";
import { describe } from "./description.ts";

const DAY = 86_400_000;
const LOCATIONS = 3;

const isoDay = (day: number) =>
  DateTime.formatIso(DateTime.makeUnsafe(day * DAY)).slice(0, 10);

// Each ATS spells these its own way: "FullTime", "Full time", "SALARIED_FT".
const EMPLOYMENT = [
  [/full|_ft\b/iu, "Full-time"],
  [/part|_pt\b/iu, "Part-time"],
  [/intern/iu, "Internship"],
  [/contract|temp|freelance/iu, "Contract"],
] as const;

const employmentOf = (raw: string) =>
  EMPLOYMENT.find(([pattern]) => pattern.test(raw))?.[1] ?? "";

const oneLine = (value: string) => value.replaceAll(/\s+/gu, " ").trim();

export interface NormalizedJob {
  readonly detail: JobDetail;
  /** `at` is the posting time in milliseconds, finer than the index's day. */
  readonly job: Omit<IndexedJob, "company"> & { readonly at: number };
  readonly key: string;
}

export const normalize = (
  company: CompanyRef,
  { ats, board }: BoardRef,
  posting: Posting,
  now: number
): NormalizedJob => {
  const id = hash32(`${ats}:${board}:${posting.id}`);
  const title = oneLine(posting.title);
  const location = [...new Set(posting.locations.map(oneLine).filter(Boolean))]
    .slice(0, LOCATIONS)
    .join(" · ");
  const at = Math.min(
    now,
    Option.match(
      posting.postedAt === undefined
        ? Option.none()
        : DateTime.make(posting.postedAt),
      { onNone: () => now, onSome: DateTime.toEpochMillis }
    )
  );
  const posted = epochDay(at);
  // Anything smaller is a rate nobody annualised, not a salary.
  const salary =
    posting.salary && posting.salary.max >= 1000 ? posting.salary : null;
  const classified = {
    fn: classifyFunction(title, posting.department),
    level: classifyLevel(title),
    workplace: posting.workplace ?? classifyWorkplace(`${title} ${location}`),
  };

  return {
    detail: {
      ...classified,
      applyUrl: posting.url,
      ats,
      company,
      department: oneLine(posting.department),
      description: describe(posting.description),
      employment: employmentOf(posting.employment),
      location,
      posted: isoDay(posted),
      salary: salary
        ? formatSalary(salary.min / 1000, salary.max / 1000, salary.currency)
        : "",
      title,
    },
    job: { ...classified, at, id, location, posted, salary, title },
    key: jobKey(company.slug, id),
  };
};
