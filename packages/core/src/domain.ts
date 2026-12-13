import { Schema } from "effect";
import { Markdown } from "effect/ui/html";

export const Ats = Schema.Literals([
  "greenhouse",
  "lever",
  "ashby",
  "rippling",
  "gem",
  "bamboohr",
  "dover",
  "comeet",
  "workable",
  "breezy",
  "smartrecruiters",
  "deel",
  "hibob",
  "leapsome",
  "yc",
]);
export type Ats = typeof Ats.Type;

export const ATS_NAMES: Readonly<Record<Ats, string>> = {
  ashby: "Ashby",
  bamboohr: "BambooHR",
  breezy: "Breezy",
  comeet: "Comeet",
  deel: "Deel",
  dover: "Dover",
  gem: "Gem",
  greenhouse: "Greenhouse",
  hibob: "HiBob",
  leapsome: "Leapsome",
  lever: "Lever",
  rippling: "Rippling",
  smartrecruiters: "SmartRecruiters",
  workable: "Workable",
  yc: "Work at a Startup",
};

export const WORKPLACES = ["remote", "hybrid", "onsite"] as const;
export const Workplace = Schema.Literals(WORKPLACES);
export type Workplace = typeof Workplace.Type;

export const FUNCTIONS = [
  "engineering",
  "data",
  "research",
  "product",
  "design",
  "sales",
  "marketing",
  "customer",
  "operations",
  "finance",
  "people",
  "legal",
] as const;
export const JobFunction = Schema.Literals(FUNCTIONS);
export type JobFunction = typeof JobFunction.Type;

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

export const STATUSES = ["active", "public", "inactive", "acquired"] as const;
export const CompanyStatus = Schema.Literals(STATUSES);
export type CompanyStatus = typeof CompanyStatus.Type;

export const SORTS = ["newest", "relevance", "salary"] as const;
export const Sort = Schema.Literals(SORTS);
export type Sort = typeof Sort.Type;

export const COMPANY_SORTS = ["jobs", "newest", "name"] as const;
export const CompanySort = Schema.Literals(COMPANY_SORTS);

export const INVESTOR_SORTS = ["name", "companies"] as const;

export const isClosed = (status: CompanyStatus | null | undefined) =>
  status === "acquired" || status === "inactive";

export const Investor = Schema.Struct({
  domain: Schema.String,
  name: Schema.String,
  slug: Schema.String,
  url: Schema.String,
});
export type Investor = typeof Investor.Type;

export const CompanyRef = Schema.Struct({
  domain: Schema.String,
  investors: Schema.Array(Schema.String),
  name: Schema.String,
  slug: Schema.String,
});
export type CompanyRef = typeof CompanyRef.Type;

export const JobRow = Schema.Struct({
  age: Schema.NullOr(Schema.Int),
  fn: Schema.NullOr(JobFunction),
  key: Schema.String,
  level: Schema.NullOr(Level),
  location: Schema.String,
  salary: Schema.String,
  title: Schema.String,
  workplace: Schema.NullOr(Workplace),
});
export type JobRow = typeof JobRow.Type;

export const JobDetail = Schema.Struct({
  applyUrl: Schema.String,
  ats: Ats,
  company: CompanyRef,
  department: Schema.String,
  description: Markdown.Document,
  employment: Schema.String,
  fn: Schema.NullOr(JobFunction),
  level: Schema.NullOr(Level),
  location: Schema.String,
  postedHour: Schema.NullOr(Schema.Int),
  salary: Schema.String,
  title: Schema.String,
  workplace: Schema.NullOr(Workplace),
});
export type JobDetail = typeof JobDetail.Type;

export const CompanyRow = Schema.Struct({
  description: Schema.String,
  domain: Schema.String,
  investors: Schema.Array(Schema.String),
  jobs: Schema.Int,
  name: Schema.String,
  slug: Schema.String,
  status: Schema.NullOr(CompanyStatus),
});
export type CompanyRow = typeof CompanyRow.Type;

export const PAGE_SIZE = 50;
export const GROUPS_PER_PAGE = 25;
export const GROUP_ROWS = 3;

const paged = <S extends Schema.Top>(row: S) =>
  Schema.Struct({ rows: Schema.Array(row), total: Schema.Int });

export const CompanyList = paged(CompanyRow);
export type CompanyList = typeof CompanyList.Type;

export const Counts = Schema.Array(Schema.Int);

export const JobGroups = Schema.Struct({
  companies: Schema.Int,
  counts: Schema.Struct({
    fn: Counts,
    investors: Counts,
    level: Counts,
    status: Counts,
    workplace: Counts,
  }),
  groups: Schema.Array(
    Schema.Struct({ company: CompanyRef, ...paged(JobRow).fields })
  ),
  jobs: Schema.Int,
});
export type JobGroups = typeof JobGroups.Type;

export const CompanyDetail = Schema.Struct({
  company: CompanyRow,
  describedBy: Schema.String,
  investors: Schema.Array(Investor),
  jobs: paged(JobRow),
});
export type CompanyDetail = typeof CompanyDetail.Type;

export const HOUR_MILLIS = 3_600_000;

export const HOURS_PER_DAY = 24;

export const DAY_MILLIS = HOURS_PER_DAY * HOUR_MILLIS;

export const epochDay = (millis: number) => Math.floor(millis / DAY_MILLIS);

export const epochHour = (millis: number) => Math.floor(millis / HOUR_MILLIS);

export const hoursSince = (postedHour: number | null, hour: number) =>
  postedHour === null ? null : Math.max(0, hour - postedHour);
