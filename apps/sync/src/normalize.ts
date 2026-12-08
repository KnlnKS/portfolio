import {
  classifyFunction,
  classifyLevel,
  classifyWorkplace,
} from "@portfolio/core/classify";
import type { CompanyRef, JobDetail } from "@portfolio/core/domain";
import { hash32, jobKey } from "@portfolio/core/ids";
import type { IndexedJob } from "@portfolio/core/jobs";
import type { Located } from "@portfolio/core/places";
import { formatSalary } from "@portfolio/core/salary";
import { oneLine } from "@portfolio/core/text";
import { DateTime, Option } from "effect";

import type { Posting, BoardRef } from "./ats/connector.ts";
import { describe } from "./description.ts";

const EMPLOYMENT = [
  [/full|_ft\b/iu, "Full-time"],
  [/part|_pt\b/iu, "Part-time"],
  [/intern/iu, "Internship"],
  [/contract|temp|freelance/iu, "Contract"],
] as const;

const LOWEST_ANNUAL_PAY = 1000;

const employmentOf = (raw: string) =>
  EMPLOYMENT.find(([pattern]) => pattern.test(raw))?.[1] ?? "";

export interface NormalizedJob {
  readonly detail: JobDetail;
  readonly job: Omit<IndexedJob, "company">;
  readonly key: string;
}

export const normalize = (
  company: CompanyRef,
  { ats, board }: BoardRef,
  posting: Posting,
  now: number,
  locate: (locations: readonly string[]) => Located
): NormalizedJob => {
  const id = hash32(`${ats}:${board}:${posting.id}`);
  const title = oneLine(posting.title);
  const located = locate(posting.locations);
  const postedAtMillis = Math.min(
    now,
    Option.match(
      posting.postedAt === undefined
        ? Option.none()
        : DateTime.make(posting.postedAt),
      { onNone: () => now, onSome: DateTime.toEpochMillis }
    )
  );
  const salary =
    posting.salary && posting.salary.max >= LOWEST_ANNUAL_PAY
      ? posting.salary
      : null;
  const classified = {
    fn: classifyFunction(title, posting.department),
    level: classifyLevel(title),
    workplace:
      posting.workplace ??
      classifyWorkplace([title, ...posting.locations].join(" ")),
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
      location: located.places.map((place) => place.at(-1)).join(" · "),
      posted: DateTime.formatUtc(DateTime.makeUnsafe(postedAtMillis), {
        dateStyle: "medium",
        locale: "en-US",
      }),
      salary: salary
        ? formatSalary(salary.min / 1000, salary.max / 1000, salary.currency)
        : "",
      title,
    },
    job: { ...classified, ...located, id, postedAtMillis, salary, title },
    key: jobKey(company.slug, id),
  };
};
