import type { Workplace } from "./domain.ts";

const ROLE = String.raw`(?:role|position|job|opportunity)`;
const SITE = String.raw`(?:on[- ]?site|in[- ]person|in[- ]office)`;
const DAYS = String.raw`[ -]?(?:days?|times|x)\b(?: ?\([^)]{0,40}\))?`;
const SOME_DAYS = String.raw`\b(?<![\d.]|\d ?[–-] ?|> ?)(?:[1-4]|one|two|three|four)\+?(?: ?(?:-|–|to|or) ?(?:[2-5]|two|three|four|five))?(?:\+| or more)?${DAYS}`;
const EVERY_DAY = String.raw`\b(?:[56]|five|six)(?<!(?:[1-4]|two|three|four)\+? ?(?:-|–|to|or) ?\w+)(?: ?(?:-|–|to|or) ?(?:[67]|six|seven))?${DAYS}`;
const A_WEEK = String.raw`(?: ?/ ?| (?:in )?(?:a |per |each |every )?)?(?:week(?:ly)?|wk)\b`;
const PRESENT = String.raw`(?:\b(?:in|at|from|on)[- ](?:the |our |an? |your )?(?:[\w'’-]+ ){0,3}(?:offices?|hub|site|hq|headquarters|person)|\bonsite)\b`;
const PLACE_OF_WORK = String.raw`\b(?:offices?|on-?site|in[- ]person|hub|hq|headquarters)\b`;
const NOT_A_PERK = String.raw`(?<!\b(?:lunch|dinner|meal|snack|breakfast|cater|travel|trial|interview)[^.\n]{0,80})`;
const WEEKDAY = String.raw`(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri)(?:days?\b|\b\.?)`;
const NEXT_WEEKDAY = String.raw`(?: ?(?:,|&|/|-|–|—|\+)(?: (?:and|&|or))? ?| (?:and|or|to|through|thru) )`;
const SOME_WEEKDAYS = String.raw`\b(?=[mtwf])(?<!${WEEKDAY}${NEXT_WEEKDAY})(?!mon\w*\.? ?(?:-|–|—|to|through|thru) ?fri)${WEEKDAY}(?:${NEXT_WEEKDAY}${WEEKDAY}){1,3}(?!${NEXT_WEEKDAY}(?:${WEEKDAY}|s(?:at|un)))(?![^.\n]{0,12}\d ?(?:[ap]\.?m|:))`;

const NOT_A_MONTH = String.raw`(?! (?:a|per|each|every) (?:month|quarter|year)| interview)`;

const attending = (days: string) => [
  String.raw`${days}${A_WEEK}${NOT_A_PERK}[^.\n]{0,25}${PRESENT}(?! interview)`,
  String.raw`${days}(?<!\b(?:one|1)-day)${NOT_A_PERK} (?:of )?(?:work(?:ing)? )?${PRESENT}${NOT_A_MONTH}`,
];
const attended = (days: string) =>
  String.raw`${PLACE_OF_WORK}[^.\n]{0,40}${days}${NOT_A_PERK}`;

const NOT_A_MIX = String.raw`(?!,?:? (?:(?:that|which) (?:blend|bridge|combine|mix|sit|span)|(?:blend|bridg|combin|spann)ing|at the (?:seam|intersection)|across|equal|half|part |split))`;

const ELSEWHERE = String.raw`(?:fully |100% )?(?:remote|hybrid)`;
const EITHER = String.raw`${ELSEWHERE}(?:(?:,? (?:or|nor|and(?:/or)?|&) | ?/ ?)${ELSEWHERE})?`;
const NOT_THIS_JOB = new RegExp(
  [
    String.raw`\b(?:not|never|no|non)[- ](?:a |an |considering |eligible for |offer(?:ing)? )?${EITHER}\b`,
    String.raw`\b(?:remote|hybrid)(?: (?:or|and|/) (?:remote|hybrid))?(?: work| roles?| candidates| applicants| options?)? (?:will|is|are|can)(?: not|n['’]t)\b`,
    String.raw`\bif (?:this|the|your) ${ROLE} (?:is|can be) (?:performed |done |based )?${EITHER}(?:ly)?\b`,
    String.raw`\b(?:for|to) (?:all |our )?${EITHER} (?:employees|staff|team ?mates|team ?members|workers)\b`,
    String.raw`\bbefore applying (?:for|to) an? ${EITHER} ${ROLE}\b`,
    String.raw`\b(?:certain|some|specific) (?!of )[^.\n]{0,60}\b(?:employees|positions|roles|teams)\b[^.\n]*`,
    String.raw`\bwhether (?:it|they|we|you)\b[^.\n]{0,40}\b(?:hybrid|office|on-?site|remote(?:ly)?)\b[^.\n]*`,
  ].join("|"),
  "gu"
);

const REMOTE = String.raw`(?:fully[- ]|100% |entirely )?remote`;
const THIS_JOB_IS_REMOTE = [
  String.raw`#li[-_ ]?remote\b`,
  String.raw`\bthis is an? (?:\w+[- ]){0,2}?${REMOTE}(?:[- ]first|(?:, [\w-]+){1,2})? ${ROLE}\b`,
  String.raw`\bthis ${ROLE} is (?:a )?${REMOTE}\b(?! (?:or|and|optional)\b| ?/)`,
];

type Phrases = readonly (readonly [Workplace, readonly string[]])[];

const SAID: Phrases = [
  ["remote", [String.raw`\bwork model:\s*remote\b`]],
  ["hybrid", [String.raw`\bwork model:\s*hybrid\b`]],
  [
    "hybrid",
    [
      String.raw`\bafter (?:passing )?probation,? (?:the|this) ${ROLE} is hybrid\b`,
      String.raw`\b${ROLE} is based in [^.\n]{2,55} with hybrid flexibility\b`,
    ],
  ],
  ["remote", [String.raw`#li[-_ ]?remote\b`]],
  [
    "hybrid",
    [
      String.raw`#li[-_ ]?hybrid\b`,
      String.raw`${SOME_DAYS}${A_WEEK} in (?:the |our )?office and ${WEEKDAY} (?:working )?from home\b`,
    ],
  ],
  [
    "onsite",
    [
      String.raw`#li[-_ ]?onsite\b`,
      String.raw`\b${ROLE} requires ${SITE} work\b`,
      String.raw`\b${SITE} ${ROLE}\b`,
      String.raw`\b(?:five|5|full[- ]time) days (?:a|per|each) week\b`,
      String.raw`\b5 days ?/ ?week\b`,
      String.raw`\bthis ${ROLE} is (?:based )?(?:fully |100% )?${SITE}\b`,
      String.raw`\b(?:fully|100%) ${SITE}\b`,
      ...attending(EVERY_DAY),
      String.raw`${PLACE_OF_WORK},? ${EVERY_DAY}${NOT_A_MONTH}`,
      attended(`${EVERY_DAY}${A_WEEK}`),
    ],
  ],
  [
    "hybrid",
    [
      String.raw`\bwork hybrid \(${SOME_DAYS}${A_WEEK}\)`,
      String.raw`(?:^|\. |\n)hybrid with (?:\w+ ){0,3}time (?:at|in) (?:the |our )?office\b`,
      String.raw`\bhybrid(?:[ -]remote)? (?:role|position)\b${NOT_A_MIX}`,
      String.raw`\bhybrid,? (?:(?:full|part)[- ]time|${SITE}|[\w]+-based|internship)(?:,? \w+){0,2} ${ROLE}\b`,
      String.raw`\b(?:is a|this) hybrid ${ROLE}\b${NOT_A_MIX}`,
      String.raw`\b${ROLE}(?: is|:)? (?:\w+ ){0,2}hybrid(?= ?(?:[.,;:(/|–-]|(?:and|at|based|from|in|or|out|with|work)\b|$))`,
      String.raw`(?:[(:|·] ?|[–—-] |\n|^)hybrid\b(?!-(?!based)|(?:,? (?:& )?|/)(?:multi|cloud|on-prem|edge)| (?!(?:in|at|from|based|out of)\b)[a-z])`,
      ...attending(SOME_DAYS),
      attended(SOME_WEEKDAYS),
      String.raw`${SOME_WEEKDAYS}${NOT_A_PERK}[^.\n]{0,40}${PRESENT}`,
      String.raw`\b(?:half|[2-8]0 ?%\)?) of (?:our|their|your) time\b[^.\n]{0,40}\bin (?:the |our |an )?office\b`,
      String.raw`${SOME_DAYS}(?:${A_WEEK})? (?:of )?(?:work(?:ing)?[ -])?(?:from home|wfh)\b${NOT_A_MONTH}`,
      String.raw`${SOME_DAYS}(?:${A_WEEK} remote(?:ly)?\b| (?:of )?remote(?:ly)?(?: work)?${A_WEEK})`,
    ],
  ],
  [
    "remote",
    [
      String.raw`\bremote[- ]${ROLE}\b`,
      String.raw`\bor remote within (?:the )?(?:us|u\.s\.|united states|canada|uk|eu)\b`,
      ...THIS_JOB_IS_REMOTE,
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
      attended(`${SOME_DAYS}${A_WEEK}`),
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

const NAMES_A_WORKPLACE =
  /hybrid|remote|office|distributed|headquarters|\bhq\b|\bhub\b|in[- ]person|\bsite\b|onsite|from home|\bwfh\b|days (?:a|per|each) week|days ?\/ ?week/u;

const likelyLines = (text: string) => {
  const lines = text.split("\n");
  const likely = lines.map((line) => NAMES_A_WORKPLACE.test(line));
  return lines.filter((_, at) => likely[at] || likely[at + 1]).join("\n");
};

const reading = (phrases: Phrases) => {
  const patterns = phrases.map(
    ([workplace, said]) => [workplace, new RegExp(said.join("|"), "u")] as const
  );
  return (description: string) => {
    const said = likelyLines(description.toLowerCase()).replaceAll(
      NOT_THIS_JOB,
      " "
    );
    return patterns.find(([, pattern]) => pattern.test(said))?.[0] ?? null;
  };
};

const saidWorkplace = reading(SAID);
export const describedWorkplace = reading([...SAID, ...HINTED]);

const saysThisJobIsRemote = new RegExp(THIS_JOB_IS_REMOTE.join("|"), "iu");

export const settledWorkplace = (
  stated: Workplace | null,
  description: string,
  title = ""
) => {
  if (
    stated === "remote" &&
    /\bhybrid\b/iu.test(title) &&
    /\bthis (?:is a hybrid (?:role|position|job)|(?:role|position|job) (?:is hybrid in|offers a hybrid work model))\b/iu.test(
      description
    )
  ) {
    return "hybrid";
  }
  if (
    stated === "remote" &&
    /\bthis is (?:not a remote|a fully on[- ]?site(?:, in[- ]office)?) (?:position|role|job)\b/iu.test(
      description
    )
  ) {
    return saidWorkplace(description) === "hybrid" ? "hybrid" : "onsite";
  }
  if (stated === "onsite") {
    const said = saidWorkplace(description);
    return said === "hybrid" ||
      (said === "remote" && saysThisJobIsRemote.test(description))
      ? said
      : stated;
  }
  return stated ?? describedWorkplace(description);
};

const NAMES_NO_WORKPLACE =
  /\bremote flexibility\b|\b(?:remote|hybrid|distributed) (?:sensing|cloud|systems?|computing|storage|caching|ledgers?|generation|energy|teleoperation)\b/gu;

const SPLIT_WEEK = new RegExp(
  String.raw`${SOME_DAYS}(?:${A_WEEK})? (?:in|on)[- ]`,
  "u"
);

export const classifyWorkplace = (text: string): Workplace | null => {
  const lower = text.toLowerCase().replaceAll(NAMES_NO_WORKPLACE, "");
  if (
    lower.includes("hybrid") ||
    /\bhíbrid[oa]\b/u.test(lower) ||
    SPLIT_WEEK.test(lower)
  ) {
    return "hybrid";
  }
  if (
    /\bremot[eo]\b|télétravail complet possible|works? from home|\bhome office\b|distributed/u.test(
      lower
    )
  ) {
    return "remote";
  }
  return /\b(?:on[-_ ]?site|in[- ]office)\b/u.test(lower) ? "onsite" : null;
};

const NOTED_HYBRID = /(?:[(,]|\s[-–—])\s*hybrid(?=\s*(?:[),–—-]|$))/iu;

export const namedWorkplace = (title: string, locations: string) =>
  NOTED_HYBRID.test(title)
    ? "hybrid"
    : (classifyWorkplace(locations) ?? classifyWorkplace(title));
