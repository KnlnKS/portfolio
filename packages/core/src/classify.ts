import { WORKPLACES } from "./domain.ts";
import type { JobFunction, Workplace } from "./domain.ts";

type Rules = readonly (readonly [JobFunction, RegExp])[];

const COMPOUNDS: Rules = [
  ["clinical", /\bbehavio\w* (?:analyst|technician)\b|\bcommunity health\b/u],
  [
    "operations",
    /\b(?:physical|industrial|site|facility|personnel|special) security\b/u,
  ],
  ["sales", /\bforward deployed\b/u],
  [
    "engineering",
    /\b(?:software (?:engineer\w*|developer|development)|(?:growth|events?|compliance|privacy|ui) (?:software )?(?:engineer\w*|developer))\b/u,
  ],
  [
    "engineering",
    /\b(?:design (?:engineer\w*|verification)|(?:rtl|asic|analog|mask|physical|pcb|ic|chip|silicon|circuit|mixed[- ]signal|soc|fpga|electrical|mechanical|structural) design(?:ers?)?)\b/u,
  ],
  [
    "engineering",
    /\b(?:(?:rf|radio|satellite|tactical|signals) communications|communications (?:systems|signals))\b/u,
  ],
  [
    "engineering",
    /\b(?:(?:security|soc|cyber\w*|threat|forensics?) (?:[\w&]+ ){0,2}analyst|information (?:systems? )?security|product security)\b/u,
  ],
  ["operations", /\bsecurity (?:officer|guard)\b/u],
  [
    "engineering",
    /^(?:(?:head|vp|vice president|director|chief) (?:of )?(?:applied )?ai|(?:applied )?ai(?: platform| algorithm| tech| team)* (?:lead|intern))$/u,
  ],
];

const TOPICS: Rules = [
  [
    "legal",
    /\b(?:legal|counsel|attorney|lawyer|solicitor|paralegal|privacy|compliance|regulatory)\b/u,
  ],
  [
    "people",
    /\b(?:recruit\w*|talent|sourcer|people (?:ops|operations|partner|team)|human resources|hr|hrbp)\b/u,
  ],
  [
    "finance",
    /\b(?:financ\w*|account(?:ant|ing)|controller|tax|treasury|payroll|fp&a|audit\w*|investor relations)\b/u,
  ],
  [
    "it",
    /\b(?:it|information technology|help ?desk|service desk|desktop support|sysadmin|systems? administrator|end[- ]user (?:support|computing))\b/u,
  ],
  [
    "customer",
    /\b(?:(?:customer|client) (?:success|support|experience|service|services|care|solutions|management)|support (?:engineer|specialist|agent|analyst)|technical support|implementation|onboarding|technical account manager)\b/u,
  ],
  [
    "retail",
    /\b(?:retail (?:sales|store|associate|ambassador|lead|floor|inventory|manager|supervisor|specialist|stylist|operations)|(?:store|shop|boutique|showroom) (?:manager|associate|lead|leader|director|supervisor|operations)|key ?holders?|barista|cashier)\b/u,
  ],
  [
    "sales",
    /\b(?:sales|account (?:executive|manager|director)|business development|bdr|sdr|partnerships?|partner (?:manager|development|sales|account)|alliances?|channel (?:manager|partner|sales|account)|resellers?|distributors?|solutions? (?:engineer|architect|consultant)|go[- ]to[- ]market|gtm|revenue)\b/u,
  ],
  [
    "marketing",
    /\b(?:marketing|marketers?|growth|content|communications|comms|brand|seo|community|developer (?:relations|advocate)|devrel|copywriter|social media|events?)\b/u,
  ],
  ["design", /\b(?:designer|design|ux|ui|creative|illustrator)\b/u],
  [
    "product",
    /\b(?:product (?:manager|management|lead|owner|director|operations|analyst)|(?:head|director|vp|vice president|chief),? (?:of )?product|(?:technical )?program manager)\b/u,
  ],
  [
    "data",
    /\b(?:data (?:scientist|analyst|engineer|science)|analytics|analyst|business intelligence)\b/u,
  ],
  ["research", /\b(?:research\w*|scientist|economists?)\b/u],
  [
    "engineering",
    /\b(?:engineer\w*|developer|swe|sre|devops|architect|programmer|technical staff|firmware|cto|software|infrastructure|security|machine learning|ml)\b/u,
  ],
  [
    "clinical",
    /\b(?:nurs(?:e|es|ing)|physicians?|surgeons?|psychiatr\w*|psycholog\w*|\w*therapists?|clinic\w*|radiolog\w*|sonograph\w*|anesthes\w*|optometrist|veterinarian|chiropract\w*|audiologist|paramedic)\b/u,
  ],
  [
    "clinical",
    /\b(?:lactation|social workers?|(?:genetic|mental health|addiction|licensed) counsel+ors?|doulas?|midwi\w+|caregiver|care (?:coordinator|navigator|manager)|health coach)\b/u,
  ],
  [
    "clinical",
    /\b(?:pharmac(?:ist|y)|dentist|dental|hygienist|dietitian|nutritionist|medical (?:assistant|director)|phlebotom\w*|(?:rn|lpn|lvn|cna|np|fnp|pmhnp|lcsw|lmft|lpc|bcba|rbt)s?)\b/u,
  ],
  ["engineering", /\b(?:qa|quality assurance|sdet)\b/u],
  [
    "trades",
    /\b(?:technicians?|machinists?|welders?|welding|cnc|electricians?|plumbers?|hvac|carpenters?|mechanics?|millwrights?|boilermakers?|ironworkers?|pipefitters?|linem[ae]n|fabricators?|assemblers?)\b/u,
  ],
  [
    "trades",
    /\b(?:construction|superintendent|foreman|warehouse|forklift|material handler|pickers?|packers?|(?:truck|delivery|safety|shuttle|bus|van|cdl|class [abc]) drivers?|couriers?)\b/u,
  ],
  [
    "trades",
    /\b(?:inspectors?|quality control|custodian|janitor\w*|maintenance)\b/u,
  ],
  [
    "operations",
    /\b(?:operations|ops|supply chain|logistics|chief of staff|strategy|procurement|assistant|executive business partner|office manager|facilities|manufactur\w*|project manager)\b/u,
  ],
];

const FUNCTION_RULES = [...COMPOUNDS, ...TOPICS];

const HEAD = /\s*[,(|]\s*|\s+[-–—]\s+/u;

export const leadPhrase = (title: string) => title.split(HEAD)[0] ?? "";

export const classifyFunction = (
  title: string,
  ...groups: readonly string[]
) => {
  const lower = title.toLowerCase();
  for (const text of [
    leadPhrase(lower),
    lower,
    ...groups.map((group) => group.toLowerCase()),
  ]) {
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

const STATED = [
  ...WORKPLACES.map(
    (workplace) => [workplace, new RegExp(`#li-${workplace}\\b`, "u")] as const
  ),
  ...DESCRIBED,
];

export const describedWorkplace = (description: string) => {
  const said = description.toLowerCase().replaceAll(DISCLAIMED, " ");
  return STATED.find(([, pattern]) => pattern.test(said))?.[0] ?? null;
};

const NAMES_NO_WORKPLACE =
  /\b(?:remote|hybrid|distributed) (?:sensing|cloud|systems?|computing|storage|ledgers?|generation|energy|teleoperation)\b/gu;

export const classifyWorkplace = (text: string): Workplace | null => {
  const lower = text.toLowerCase().replaceAll(NAMES_NO_WORKPLACE, "");
  if (lower.includes("hybrid")) {
    return "hybrid";
  }
  if (/\bremote\b|work from home|distributed/u.test(lower)) {
    return "remote";
  }
  return /\b(?:on[-_ ]?site|in[- ]office)\b/u.test(lower) ? "onsite" : null;
};
