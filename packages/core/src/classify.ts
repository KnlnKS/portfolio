import { WORKPLACES } from "./domain.ts";
import type { JobFunction, Workplace } from "./domain.ts";

type Rules = readonly (readonly [JobFunction, RegExp])[];

const OPEN_CALLS: Rules = [
  ["general", /^(?:join\b|open (?:position|role)s?$)/u],
  [
    "general",
    /(?<!\b(?:of|director,|manager,) )\btalent (?:communit(?:y|ies)|network|pipeline|pool)\b(?! (?:manage|lead))/u,
  ],
  [
    "general",
    /\b(?:general|open|speculative|spontaneous|unsolicited) applications?\b|\bgeneral (?:consideration|inquir(?:y|ies)|interest|opportunit(?:y|ies)|roles|submissions?)\b/u,
  ],
  [
    "general",
    /\bfuture (?:[\w-]+ ){0,2}(?:considerations?|openings?|opportunit(?:y|ies)|positions?|roles?)\b/u,
  ],
  [
    "general",
    /\b(?:can|did|do)n?['’]?t (?:find|see)\b|\bnot seeing\b|\bdream job\b|\bin touch\b|\b(?:expressions? of|express your|register your) interest\b/u,
  ],
  [
    "general",
    /\bbancos? de talentos\b|\binitiativbewerbung\b|\bcandidature spontanée/u,
  ],
];

const COMPOUNDS: Rules = [
  ["clinical", /\bbehavio\w* (?:analyst|technician)\b|\bcommunity health\b/u],
  [
    "operations",
    /\b(?:physical|industrial|site|facility|personnel|special) security\b/u,
  ],
  ["sales", /\bforward deployed\b/u],
  [
    "design",
    /\b(?:brand|communications?|content|events?|growth|marketing)(?: (?:&|and) \w+)? design(?:ers?)?\b(?! engineer)/u,
  ],
  [
    "engineering",
    /\b(?:software (?:engineer\w*|developer|development)|(?:growth|events?|compliance|privacy|ui) (?:software )?(?:engineer\w*|developer))\b/u,
  ],
  [
    "engineering",
    /\b(?:design (?:[\w&]+ ){0,2}(?:engineer\w*|verification|architect)|(?:rtl|serdes|data center|asic|analog|mask|physical|pcb|ic|chip|silicon|circuit|mixed[- ]signal|soc|fpga|electrical|mechanical|structural) design(?:ers?)?)\b/u,
  ],
  [
    "engineering",
    /\b(?:(?:rf|radio|satellite|tactical|signals) communications|communications (?:systems|signals))\b/u,
  ],
  [
    "engineering",
    /\b(?:(?:security|soc|cyber\w*|threat|forensics?|incident response|infosec|comsec|vulnerab\w*) (?:[\w&]+ ){0,2}analyst|information (?:systems? )?security|product security)\b/u,
  ],
  ["operations", /\bsecurity (?:officer|guard)\b/u],
  ["marketing", /\banalyst relations\b/u],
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
    /\b(?:recruit\w*|talent|sourcer|people (?:&|and|analytics?|analyst|business|experience|operations|ops|partner|programs?|systems|team)|(?:chief|director|head|vice president|vp),? (?:of )?people|human resources|hr|hrbp|hris|total rewards)\b/u,
  ],
  [
    "finance",
    /\b(?:financ\w*|account(?:ant|ing)|controller|tax|treasury|payroll|fp&a|audit\w*|investor relations|accounts (?:payable|receivable)|actuar\w*|bookkeep\w*|underwrit\w*)\b/u,
  ],
  [
    "it",
    /\b(?:it|information technology|business (?:applications?|systems?|technology)|help ?desk|service desk|desktop support|sysadmin|systems? administrator|end[- ]user (?:support|computing))\b/u,
  ],
  [
    "customer",
    /\b(?:(?:customer|client) (?:success|support|experience|service|services|care|solutions|management)|support (?:engineer|specialist|agent|analyst)|technical support|implementations?|onboarding|technical account manage(?:r|ment)|csm)\b/u,
  ],
  [
    "retail",
    /\b(?:retail (?:sales|store|associate|ambassador|lead|floor|inventory|manager|supervisor|specialist|stylist|operations)|(?:store|shop|boutique|showroom) (?:manager|associate|lead|leader|director|supervisor|operations)|key ?holders?|barista|cashier)\b/u,
  ],
  [
    "sales",
    /\b(?:sales|account (?:executive|manager|management|director|development)|business development|bdr|sdr|partnerships?|partner (?:manager|development|sales|account)|alliances?|channel (?:manager|partner|sales|account)|resellers?|distributors?|solutions? (?:engineer|architect|consultant)|go[- ]to[- ]market|gtm|revenue)\b/u,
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
    /\b(?:data (?:scientist|analyst|engineer|science)|analytics|(?:bi|insights?|quantitative|reporting|statistical) analyst|business intelligence)\b/u,
  ],
  [
    "research",
    /\b(?:research\w*|scientist|economists?|\w*biologist|\w*chemist|\w*physicist|\w*statistic(?:s|ian))\b/u,
  ],
  [
    "engineering",
    /\b(?:engineer\w*|developer|swe|sre|devops|architect|programmer|technical staff|firmware|cto|software|infrastructure|security|machine learning|ml)\b/u,
  ],
  [
    "clinical",
    /\b(?:nurs(?:e|es|ing)|physicians?|surgeons?|psychiatr\w*|psycholog\w*|\w*therapists?|clinic\w*|radiolog\w*|sonograph\w*|anesthes\w*|optometrist|veterinarian|chiropract\w*|audiologist|dermatolog\w*|neurologist|paramedic|\w+-language pathologist|language pathologist)\b/u,
  ],
  [
    "clinical",
    /\b(?:lactation|social workers?|(?:genetic|mental health|addiction|licensed) counsel+ors?|doulas?|midwi\w+|caregiver|care (?:coordinator|navigator|manager)|health coach(?:es)?|behavioral health|(?:advanced practice|medical) provider|medical (?:affairs|scribe|science liaison))\b/u,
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

const LAST_RESORTS: Rules = [
  [
    "engineering",
    /\b(?:(?:tech|technical) lead|full[- ]stack|hardware|cyber\w*|(?:structural|systems|thermofluids) analyst)\b/u,
  ],
  [
    "customer",
    /\b(?:professional services|engagement manager|deployment (?:strategist|lead|manager))\b/u,
  ],
  ["sales", /\b(?:renewals?|deal desk)\b/u],
  [
    "retail",
    /\b(?:merchandis\w*|chefs?|cooks?|culinary|dishwasher|piercer|(?:floor|shift) (?:lead|supervisor)|store)\b/u,
  ],
  [
    "design",
    /\b(?:artists?|animators?|photographer|video(?:grapher| editor| producer))\b/u,
  ],
  [
    "marketing",
    /\b(?:public relations|media (?:buyer|planner)|producer|editor|journalist)\b/u,
  ],
  ["legal", /\b(?:(?:government|public) affairs|policy|kyc|aml|grc)\b/u],
  ["product", /\b(?:product|program management|technical writer)\b/u],
  [
    "finance",
    /\b(?:billing|credit|collections (?:agent|analyst|associate|manager|representative|specialist)|commissions?|invest(?:ing|ments?)|pricing|trad(?:er|ing))\b/u,
  ],
  ["people", /\b(?:compensation|(?<!full )benefits)\b/u],
  [
    "operations",
    /\b(?:sourcing|buyer|plann(?:er|ing)|commodity|inventory|fulfillment|logistician|supply|workplace|real estate|general manager|safety|ehs|risk|fraud|claims|adjuster|project management|business analyst)\b/u,
  ],
  ["clinical", /\b(?:medical|patient|physiotherap\w*|ultrasound)\b/u],
];

const TITLE_RULES = [...COMPOUNDS, ...TOPICS];
const GROUP_RULES = [...TITLE_RULES, ...LAST_RESORTS];

const HEAD = /\s*[,(|]\s*|\s+[-–—]\s+/u;

export const leadPhrase = (title: string) => title.split(HEAD)[0] ?? "";

export const classifyFunction = (
  title: string,
  ...groups: readonly string[]
) => {
  const lower = title.toLowerCase();
  const readings: readonly (readonly [string, Rules])[] = [
    [lower, OPEN_CALLS],
    [leadPhrase(lower), TITLE_RULES],
    [lower, TITLE_RULES],
    [lower, LAST_RESORTS],
    ...groups.map((group) => [group.toLowerCase(), GROUP_RULES] as const),
  ];
  for (const [text, rules] of readings) {
    const rule = rules.find(([, pattern]) => pattern.test(text));
    if (rule) {
      return rule[0];
    }
  }
  return null;
};

const ROLE = String.raw`(?:role|position|job|opportunity)`;
const SITE = String.raw`(?:on[- ]?site|in[- ]person|in[- ]office)`;
const DAYS = String.raw`[ -]?(?:days?|times|x)\b(?: ?\([^)]{0,40}\))?`;
const SOME_DAYS = String.raw`\b(?<![\d.]|\d ?[–-] ?|> ?)(?:[1-4]|one|two|three|four)\+?(?: ?(?:-|–|to|or) ?(?:[2-5]|two|three|four|five))?(?:\+| or more)?${DAYS}`;
const EVERY_DAY = String.raw`\b(?:[56]|five|six)(?<!(?:[1-4]|two|three|four)\+? ?(?:-|–|to|or) ?\w+)(?: ?(?:-|–|to|or) ?(?:[67]|six|seven))?${DAYS}`;
const A_WEEK = String.raw`(?: ?/ ?| (?:in )?(?:a |per |each |every )?)?(?:week(?:ly)?|wk)\b`;
const PRESENT = String.raw`(?:\b(?:in|at|from|on)[- ](?:the |our |an? |your )?(?:[\w'’-]+ ){0,3}(?:offices?|hub|site|hq|headquarters|person)|\bonsite)\b`;
const PLACE_OF_WORK = String.raw`\b(?:offices?|on-?site|in[- ]person|hub|hq|headquarters)\b`;
const NOT_A_PERK = String.raw`(?<!\b(?:lunch|dinner|meal|snack|breakfast|cater|travel|trial|interview)[^.\n]{0,80})`;

const NOT_A_MONTH = String.raw`(?! (?:a|per|each|every) (?:month|quarter|year)| interview)`;

const attending = (days: string) => [
  String.raw`${days}${A_WEEK}${NOT_A_PERK}[^.\n]{0,25}${PRESENT}(?! interview)`,
  String.raw`${days}(?<!\b(?:one|1)-day)${NOT_A_PERK} (?:of )?(?:work(?:ing)? )?${PRESENT}${NOT_A_MONTH}`,
];
const attended = (days: string) =>
  String.raw`${PLACE_OF_WORK}[^.\n]{0,40}${days}${A_WEEK}${NOT_A_PERK}`;

const NOT_A_MIX = String.raw`(?!,?:? (?:(?:that|which) (?:blend|bridge|combine|mix|sit|span)|(?:blend|bridg|combin|spann)ing|at the (?:seam|intersection)|across|equal|half|part ))`;

const DISCLAIMED =
  /\b(?:not|never|no|non)[- ](?:a |an |considering |offer(?:ing)? )?(?:fully |100% )?(?:remote|hybrid)\b|\b(?:remote|hybrid)(?: (?:or|and|\/) (?:remote|hybrid))?(?: work| roles?| candidates| applicants| options?)? (?:will|is|are|can)(?: not|n['’]t)\b/gu;

type Phrases = readonly (readonly [Workplace, readonly string[]])[];

const SAID: Phrases = [
  ...WORKPLACES.map(
    (workplace) => [workplace, [String.raw`#li[-_ ]?${workplace}\b`]] as const
  ),
  [
    "onsite",
    [
      String.raw`\b${SITE} ${ROLE}\b`,
      String.raw`\b(?:five|5|full[- ]time) days (?:a|per|each) week\b`,
      String.raw`\b5 days ?/ ?week\b`,
      String.raw`\bthis ${ROLE} is (?:based )?(?:fully |100% )?${SITE}\b`,
      String.raw`\b(?:fully|100%) ${SITE}\b`,
      ...attending(EVERY_DAY),
      String.raw`${PLACE_OF_WORK},? ${EVERY_DAY}${NOT_A_MONTH}`,
      attended(EVERY_DAY),
    ],
  ],
  [
    "hybrid",
    [
      String.raw`\bhybrid(?:[ -]remote)? (?:role|position)\b${NOT_A_MIX}`,
      String.raw`\bhybrid,? (?:(?:full|part)[- ]time|${SITE}|[\w]+-based|internship)(?:,? \w+){0,2} ${ROLE}\b`,
      String.raw`\b(?:is a|this) hybrid ${ROLE}\b${NOT_A_MIX}`,
      String.raw`\b${ROLE}(?: is|:)? (?:\w+ ){0,2}hybrid(?= ?(?:[.,;:(/|–-]|(?:and|at|based|from|in|or|out|with|work)\b|$))`,
      String.raw`(?:[(:|·] ?|[–—-] |\n|^)hybrid\b(?!-(?!based)|(?:,? (?:& )?|/)(?:multi|cloud|on-prem|edge)| (?!(?:in|at|from|based|out of)\b)[a-z])`,
      ...attending(SOME_DAYS),
      String.raw`${SOME_DAYS}(?:${A_WEEK})? (?:of )?(?:work(?:ing)?[ -])?(?:from home|wfh)\b${NOT_A_MONTH}`,
      String.raw`${SOME_DAYS}(?:${A_WEEK} remote(?:ly)?\b| (?:of )?remote(?:ly)?(?: work)?${A_WEEK})`,
    ],
  ],
  [
    "remote",
    [
      String.raw`\bremote[- ]${ROLE}\b`,
      String.raw`\bthis (?:is a )?${ROLE}(?: is)? (?:fully |100% )?remote\b`,
      String.raw`\b(?:role|position|job) (?:is|can be) (?:performed |done |based )?(?:fully |100% )?remote(?:ly)?\b`,
      String.raw`\b(?:location|workplace|work type)[:\s–-]{1,4}(?:\w+ ){0,2}remote\b`,
      String.raw`\b(?:fully|100%|completely|entirely|primarily) (?:remote|distributed)\b(?!,| or | work| option)`,
      String.raw`\bremote[- ]first\b`,
    ],
  ],
  [
    "hybrid",
    [
      String.raw`(?<!\bremote(?: and| or|/| /) ?)\bhybrid (?:work(?:place|ing)?\b(?!-| (?:options?|opportunit|flexib|workforce|can|may))|(?:policy|(?:in-office )?schedules?|set-?up|arrangements?|basis|office|way of working)\b)`,
      String.raw`\b(?:in|on|with|offers?|our|follows?) (?:a |our )?hybrid model\b(?! (?:of|serving|combining))|\bhybrid model based\b`,
      String.raw`\bhybrides? arbeit|\b(?:travail|mode|poste|calendrier|organisation) hybride\b`,
      attended(SOME_DAYS),
    ],
  ],
  ["remote", [String.raw`\b(?:based|or) remotely (?:with)?in\b`]],
];

const HINTED: Phrases = [
  [
    "hybrid",
    [
      String.raw`\bhybrid (?:work(?:place|ing)?|model|culture|environment|team|approach|structure|format)\b`,
    ],
  ],
];

const reading = (phrases: Phrases) => {
  const patterns = phrases.map(
    ([workplace, said]) => [workplace, new RegExp(said.join("|"), "u")] as const
  );
  return (description: string) => {
    const said = description.toLowerCase().replaceAll(DISCLAIMED, " ");
    return patterns.find(([, pattern]) => pattern.test(said))?.[0] ?? null;
  };
};

const saidWorkplace = reading(SAID);
export const describedWorkplace = reading([...SAID, ...HINTED]);

export const settledWorkplace = (
  stated: Workplace | null,
  description: string
) => {
  if (stated === "onsite") {
    return saidWorkplace(description) === "hybrid" ? "hybrid" : stated;
  }
  return stated ?? describedWorkplace(description);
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
