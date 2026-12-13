import type { JobFunction, Workplace } from "./domain.ts";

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

const HEAD = /\s*[,(|]\s*|\s+[-–—]\s+/u;

export const leadPhrase = (title: string) => title.split(HEAD)[0] ?? "";

export const classifyFunction = (title: string, department = "") => {
  const lower = title.toLowerCase();
  for (const text of [leadPhrase(lower), lower, department.toLowerCase()]) {
    const rule = FUNCTION_RULES.find(([, pattern]) => pattern.test(text));
    if (rule) {
      return rule[0];
    }
  }
  return null;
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
