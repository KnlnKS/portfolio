import { Array as Arr, Schema } from "effect";

export const WORKPLACES = ["remote", "hybrid", "onsite"] as const;
export const Workplace = Schema.Literals(WORKPLACES);
export type Workplace = typeof Workplace.Type;
export const UNSAID_WORKPLACE: Workplace = "onsite";

export const FUNCTIONS = [
  "engineering",
  "it",
  "data",
  "research",
  "product",
  "design",
  "sales",
  "marketing",
  "customer",
  "retail",
  "operations",
  "trades",
  "finance",
  "people",
  "legal",
  "clinical",
] as const;
export const JobFunction = Schema.Literals(FUNCTIONS);
export type JobFunction = typeof JobFunction.Type;

export const isVisibleFunction = (fn: JobFunction | null) =>
  fn !== "retail" && fn !== "trades" && fn !== "clinical";
export const VISIBLE_FUNCTIONS = FUNCTIONS.filter(isVisibleFunction);

export const LEVELS = [
  "intern",
  "junior",
  "mid",
  "senior",
  "staff",
  "manager",
  "executive",
] as const;
export const Level = Schema.Literals(LEVELS);
export type Level = typeof Level.Type;

export const STATUSES = ["private", "public", "acquired"] as const;
export const CompanyStatus = Schema.Literals(STATUSES);
export type CompanyStatus = typeof CompanyStatus.Type;

export const PAY_FLOORS = [100, 150, 200, 250, 300, 400] as const;

export const POSTED_DAYS = [30, 7, 3, 1] as const;

export const SORTS = ["relevance", "newest", "salary"] as const;
export const Sort = Schema.Literals(SORTS);

export const COMPANY_SORTS = ["relevance", "jobs", "newest", "name"] as const;
export const CompanySort = Schema.Literals(COMPANY_SORTS);

export const Investor = Schema.Struct({
  domain: Schema.String,
  logo: Schema.Boolean,
  name: Schema.String,
  slug: Schema.String,
});
export type Investor = typeof Investor.Type;

export const CompanyRef = Schema.Struct({
  domain: Schema.String,
  investors: Schema.Array(Schema.String),
  logo: Schema.Boolean,
  name: Schema.String,
  slug: Schema.String,
});
export type CompanyRef = typeof CompanyRef.Type;

export const JobRow = Schema.Struct({
  key: Schema.String,
  location: Schema.String,
  posted: Schema.NullOr(Schema.Int),
  requisition: Schema.NullOr(Schema.String),
  salary: Schema.String,
  title: Schema.String,
  url: Schema.NullOr(Schema.String),
  workplace: Workplace,
});
export type JobRow = typeof JobRow.Type;

const JobLink = Schema.Struct({
  requisition: Schema.NonEmptyString,
  url: Schema.String,
});
export const JobLinks = Schema.Record(Schema.String, JobLink);
export type JobLinks = typeof JobLinks.Type;

export const Postings = Schema.NonEmptyArray(JobRow);
export type Postings = typeof Postings.Type;

export const linked = (
  rows: readonly Postings[],
  linkOf: (key: string) => Pick<JobRow, "url" | "requisition"> | null
) =>
  rows.map(
    Arr.map((row) => {
      const link = row.url === null && linkOf(row.key);
      return link ? { ...row, ...link } : row;
    })
  );

export const CompanyRow = Schema.Struct({
  ...CompanyRef.fields,
  description: Schema.String,
  jobs: Schema.Int,
  status: CompanyStatus,
});
export type CompanyRow = typeof CompanyRow.Type;

export const PAGE_SIZE = 50;
export const GROUPS_PER_PAGE = 25;
export const GROUP_ROWS = 3;

const paged = <S extends Schema.Top>(row: S) =>
  Schema.Struct({ rows: Schema.Array(row), total: Schema.Int });

const Counts = Schema.Record(Schema.String, Schema.Int);
export type Counts = typeof Counts.Type;

export const CompanyList = Schema.Struct({
  without: Counts,
  ...paged(CompanyRow).fields,
  counts: Schema.Struct({ investors: Counts, status: Counts }),
});
export type CompanyList = typeof CompanyList.Type;

export const JobGroups = Schema.Struct({
  without: Counts,
  companies: Schema.Int,
  counts: Schema.Struct({
    days: Counts,
    fn: Counts,
    investors: Counts,
    level: Counts,
    only: Schema.Struct({ saved: Schema.Int, hidden: Schema.Int }),
    pay: Counts,
    places: Counts,
    status: Counts,
    workplace: Counts,
  }),
  groups: Schema.Array(
    Schema.Struct({ company: CompanyRef, ...paged(Postings).fields })
  ),
  jobs: Schema.Int,
});
export type JobGroups = typeof JobGroups.Type;

export const CompanyDetail = Schema.Struct({
  company: CompanyRow,
  describedBy: Schema.String,
  investors: Schema.Array(Investor),
  jobs: paged(Postings),
});
export type CompanyDetail = typeof CompanyDetail.Type;

export const HOUR_MILLIS = 3_600_000;

export const HOURS_PER_DAY = 24;

export const DAY_MILLIS = HOURS_PER_DAY * HOUR_MILLIS;

export const epochDay = (millis: number) => Math.floor(millis / DAY_MILLIS);

export const epochHour = (millis: number) => Math.floor(millis / HOUR_MILLIS);
