import type { JobFunction, Workplace } from "./domain.ts";

type Rules = readonly (readonly [JobFunction, RegExp])[];

const COMPOUNDS: Rules = [
  ["clinical", /\bbehavio\w* (?:analyst|technician)\b/u],
  [
    "operations",
    /\b(?:physical|industrial|site|facility|personnel|special) security\b/u,
  ],
  [
    "engineering",
    /\b(?:(?:growth|content|events?|compliance|ui) (?:software )?(?:engineer\w*|developer)|design (?:engineer\w*|verification)|(?:rf|radio|satellite|tactical|signals) communications|communications (?:systems|signals)|(?:security|soc|cyber\w*|threat|forensics?) (?:[\w&]+ ){0,2}analyst|information (?:systems? )?security)\b/u,
  ],
  ["operations", /\bsecurity (?:officer|guard)\b/u],
];

const TOPICS: Rules = [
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
  ["design", /\b(?:designer|design|ux|ui|creative|illustrator)\b/u],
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
    "clinical",
    /\b(?:nurs(?:e|es|ing)|physicians?|psychiatr\w*|psycholog\w*|\w*therapists?|clinic\w*|(?:genetic|mental health|addiction|licensed) counsel+ors?|doulas?|midwi\w+|pharmacist|dentist|dental|hygienist|dietitian|nutritionist|medical (?:assistant|director)|phlebotom\w*|caregiver|care (?:coordinator|navigator|manager)|health coach|(?:rn|lpn|lvn|cna|np|fnp|pmhnp|lcsw|lmft|lpc|bcba|rbt)s?)\b/u,
  ],
  [
    "operations",
    /\b(?:operations|ops|supply chain|logistics|chief of staff|strategy|procurement|assistant|office manager|facilities|manufactur\w*|technician|project manager)\b/u,
  ],
];

const FUNCTION_RULES = [...COMPOUNDS, ...TOPICS];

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

const DAYS = String.raw`(?:\d|one|two|three|four|five)(?:\s*(?:-|–|to|or)\s*(?:\d|two|three|four|five))?`;
const ROLE = String.raw`(?:role|position|job|opportunity)`;

const DISCLAIMED =
  /\b(?:not|never|no|non)[- ](?:a |an |considering |offer(?:ing)? )?(?:fully |100% )?(?:remote|hybrid)\b|\b(?:remote|hybrid)(?: (?:or|and|\/) (?:remote|hybrid))?(?: work| roles?| candidates| applicants| options?)? (?:will|is|are|can)(?: not|n['’]t)\b/gu;

const DESCRIBED: readonly (readonly [Workplace, RegExp])[] = [
  [
    "onsite",
    new RegExp(
      String.raw`\b(?:on[- ]?site|in[- ]person|in[- ]office) ${ROLE}\b|\b(?:five|5|full[- ]time) days (?:a|per|each) week\b|\b5 days ?/ ?week\b|\bthis ${ROLE} is (?:based )?(?:fully |100% )?(?:on[- ]?site|in[- ]person|in[- ]office)\b|\b(?:fully|100%) (?:on[- ]?site|in[- ]office|in[- ]person)\b`,
      "u"
    ),
  ],
  [
    "hybrid",
    new RegExp(
      String.raw`\b(?:is a|this) hybrid ${ROLE}\b|\bhybrid (?:role|position|schedule|working)\b|\b${DAYS}\s*days? (?:a|per|each) week (?:in|at|from) (?:the|our|an?) (?:\w+ )?office\b|\bin[- ]office ${DAYS} days\b`,
      "u"
    ),
  ],
  [
    "remote",
    new RegExp(
      String.raw`\b(?:fully|100%|completely|entirely) remote ${ROLE}\b|\bremote[- ]${ROLE}\b|\bthis (?:is a )?${ROLE}(?: is)? (?:fully |100% )?remote\b|\b(?:role|position|job) (?:is|can be) (?:performed |done |based )?(?:fully |100% )?remote(?:ly)?\b`,
      "u"
    ),
  ],
];

export const describedWorkplace = (description: string) => {
  const said = description.toLowerCase().replaceAll(DISCLAIMED, " ");
  return DESCRIBED.find(([, pattern]) => pattern.test(said))?.[0] ?? null;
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
