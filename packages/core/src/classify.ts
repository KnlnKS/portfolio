import type { JobFunction, Level, Workplace } from "./domain.ts";

// Ordered: the first rule that matches wins, so customer-facing "engineer"
// titles are claimed before the generic engineering rule sees them.
const FUNCTION_RULES: readonly (readonly [JobFunction, RegExp])[] = [
  ["legal", /\b(?:legal|counsel|attorney|paralegal|compliance|regulatory)\b/u],
  [
    "people",
    /\b(?:recruit\w*|talent|sourcer|people (?:ops|operations|partner|team)|human resources|hr|hrbp)\b/u,
  ],
  [
    "finance",
    /\b(?:financ\w*|account(?:ant|ing)|controller|tax|treasury|payroll|fp&a|audit\w*|investor relations)\b/u,
  ],
  [
    "customer",
    /\b(?:customer (?:success|support|experience|service|care)|support (?:engineer|specialist|agent|analyst)|technical support|implementation|onboarding|technical account manager)\b/u,
  ],
  [
    "sales",
    /\b(?:sales|account (?:executive|manager|director)|business development|bdr|sdr|partnerships?|solutions? (?:engineer|architect|consultant)|forward deployed|go[- ]to[- ]market|gtm|revenue)\b/u,
  ],
  [
    "marketing",
    /\b(?:marketing|growth|content|communications|comms|brand|seo|community|developer (?:relations|advocate)|devrel|copywriter|social media|events?)\b/u,
  ],
  [
    "design",
    /\b(?:designer|design(?! engineer)|ux|ui|creative|illustrator)\b/u,
  ],
  [
    "product",
    /\b(?:product (?:manager|management|lead|owner|director|operations|analyst)|head of product|vp,? (?:of )?product|(?:technical )?program manager)\b/u,
  ],
  [
    "data",
    /\b(?:data (?:scientist|analyst|engineer|science)|analytics|analyst|business intelligence)\b/u,
  ],
  ["research", /\b(?:research\w*|scientist)\b/u],
  [
    "engineering",
    /\b(?:engineer\w*|developer|swe|sre|devops|architect|programmer|technical staff|firmware|cto|software|infrastructure|security|machine learning|ml|ai)\b/u,
  ],
  [
    "operations",
    /\b(?:operations|ops|supply chain|logistics|chief of staff|strategy|procurement|assistant|office manager|facilities|manufactur\w*|technician|project manager)\b/u,
  ],
];

const INDIVIDUAL_MANAGER =
  /\b(?:product|program|project|account|community|partner|success|case|office|campaign|content|social media|event|relationship|category|brand|portfolio|territory|channel) manager\b/u;

const LEVEL_RULES: readonly (readonly [Level, RegExp])[] = [
  ["intern", /\b(?:intern(?:ship)?|co-?op|apprentice|working student)\b/u],
  [
    "executive",
    /\b(?:chief|c[efimopt]o|vp|svp|evp|vice president|head of|president|general manager)\b/u,
  ],
  ["manager", /\b(?:director|manager|team lead)\b/u],
  ["staff", /\b(?:staff|principal|distinguished|fellow)\b/u],
  ["senior", /\b(?:senior|sr|lead|iii|iv)\b/u],
  [
    "junior",
    /\b(?:junior|jr|associate|entry[- ]level|new grad\w*|graduate|early career|university)\b/u,
  ],
];

const HEAD = /\s*[,(|]\s*|\s+[-–—]\s+/u;

// The lead phrase names the role ("Product Manager, Growth" is product, not
// marketing); the team suffix and the ATS department only break ties.
export const classifyFunction = (title: string, department = "") => {
  const lower = title.toLowerCase();
  for (const text of [
    lower.split(HEAD)[0] ?? "",
    lower,
    department.toLowerCase(),
  ]) {
    const rule = FUNCTION_RULES.find(([, pattern]) => pattern.test(text));
    if (rule) {
      return rule[0];
    }
  }
  return null;
};

/** Unmarked titles ("Software Engineer") are overwhelmingly mid-level. */
export const classifyLevel = (title: string): Level => {
  const text = title.toLowerCase();
  const level = LEVEL_RULES.find(([, pattern]) => pattern.test(text))?.[0];
  return level === "manager" && INDIVIDUAL_MANAGER.test(text)
    ? (LEVEL_RULES.slice(3).find(([, pattern]) => pattern.test(text))?.[0] ??
        "mid")
    : (level ?? "mid");
};

export const classifyWorkplace = (text: string): Workplace | null => {
  const lower = text.toLowerCase();
  if (lower.includes("hybrid")) {
    return "hybrid";
  }
  if (/\bremote\b|work from home|distributed/u.test(lower)) {
    return "remote";
  }
  return /\b(?:on[-_ ]?site|in[- ]office)\b/u.test(lower) ? "onsite" : null;
};
