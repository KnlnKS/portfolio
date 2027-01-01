import { LEVELS } from "./domain.ts";
import type { Level } from "./domain.ts";
import { leadPhrase } from "./function.ts";

const NAMES_NO_LEVEL: readonly RegExp[] = [
  /\s(?:to|for|supporting)\s(?:the |our )?(?:ceo|c[a-z]{1,3}o|chief|co-?founders?|founders?|president|vp|svp|evp|vice president|head of|general manager|executives?|leadership)\b[^,(|–—]*/gu,
  /\boffice of\b[^,(|–—]*|\b(?:ceo|c[a-z]{1,3}o|founders?|founder's)(?:'s)? office\b/gu,
  /\bmember of (?:the )?(?:\w+ ){0,2}staff\b|\b(?:technical|research|gtm|clinical|medical|sales|support|veterinary) (?:field )?staff\b|\bmts\b/gu,
  /\bstaff (?=(?:accountant|attorney|auditor|counsel|nurse|pharmacist|physician|psychiatr\w+|writer)\b)/gu,
  /\b(?:senior|sr\.?) (?=(?:staff|principal)\b)/gu,
  /\b(?:shift|crew|kitchen) lead(?:er)?\b|\bcrew chief\b|\blead gen\w*|\bmid[- ]market\b/gu,
  /\b(?:(?:early|emerging) (?:careers?|talent)|university|campus|new grads?|graduate|interns?(?:hips?)?)(?: (?:&|and) [\w ]+?)? (?=recruit|sourc|relations|program manager|onboarding|hiring)/gu,
];

const NAMES_A_LEVEL: readonly (readonly [Level, RegExp])[] = [
  [
    "senior",
    /\bchief of staff\b|\bassociate general counsel\b|\b(?:account|client|business development|partner) director\b/gu,
  ],
  ["mid", /\bassociate counsel\b/gu],
  [
    "staff",
    /\bchief (?:engineer|architect)\b|\btechnical fellow\b|\bfield (?:c[it]s?o|chief \w+(?: \w+)? officer)\b/gu,
  ],
  [
    "intern",
    /\bwerkstudent\w*|\bpraktik\w*|\bstagiaire|^stage\b|\balternan\w*|\best[aá]gi\w*|\bbecari\w*|\bpasant\w*|\bpr[aá]cticas\b|\btirocin\w*|\bstagist\w*/gu,
  ],
];

const INTERN =
  /\bintern(?:ship)?s?\b|\bco-?op\b|\bapprentice\w*|\bworking student\b|实习生|インターン|인턴/u;

const EXECUTIVE_ROLE = /\b(?:chief|ceo|cfo|cto|coo|cmo|cio|cpo|ciso|chro)\b/u;

const EXECUTIVE =
  /\b(?:[aers]?vp|vice president|head of|president|general manager|director)\b/u;

const LEADS_DIRECTORS =
  /\byou(?: will|['’]ll) (?:lead|manage|oversee) (?:a |the |our )?team of (?:\d+ )?directors\b/iu;

const ENTRY_ROLE =
  /\bthis (?:is an entry[- ]level (?:role|position|job)|(?:role|position|job) is (?:an )?entry[- ]level)\b/iu;

const SALES_DIRECTOR = /\bsales director\b/u;

const LEADS_SELLERS =
  /\b(?:lead|manag|coach|hir|recruit|build|develop|oversee|responsible for)\w*\b[^.\n]{0,80}\b(?:team of|sales team|account executives|aes|managers|sellers|reps|your team|direct (?:team|reports?))\b/u;

const LESSER_DIRECTOR = /\bassociate director\b/u;

const RUNS_A_SHOP =
  /(?:\b(?:caf[eé]|shop|store|restaurant|guest)(?![a-rt-z])[^]*?){3}/u;

const LEADS_PEOPLE =
  /^(?:(?:senior|sr\.?|group|associate) )?manager\b|\b(?:engineering|software development|engineer|design|team|people|store|area|regional|district|site|plant|branch|production|construction|sdr|bdr|sales development|group product|lead) manager\b|\b(?:team lead(?:er)?|supervisor|foreman|direct(?:eur|rice) (?:adjoint(?:e|\(e\))? )?de magasin)\b/u;

const MAY_LEAD_PEOPLE = /\b(?:manager|director|lead)\b/u;

const SAYS_IT_LEADS_PEOPLE =
  /\b(?:(?:your|with|manag\w*|lead\w*|coach\w*|develop\w*|motivat\w*|\d+\+?) direct reports\b|people management (?:experience|responsibilit\w*)|people management: (?=oversee|manage|supervise|lead)|(?:includes?|with) people management\b|manag(?:e|ing) (?:a|your) team\b|lead(?:ing)? (?:a|your) team of \w+|lead and train (?:a |the )?(?:\w+ ){0,2}team|supervise and support (?:pharmacists|nurses|staff)|(?:build|grow)(?:ing)?,? and (?:lead|manage|scale)(?:ing)? (?:a|your|the) (?:skilled )?team\b|manag(?:e|ing),? (?:coach(?:ing)?,? )?and develop (?:a |the |your )?(?:[\w-]+ ){0,3}?(?:team|direct reports?|people|individual contributors|staff)\b|supervis(?:e|ing) (?:a|the|your) (?:team|staff|crew)\b)/u;

const INDIVIDUAL_REMIT =
  /\b(?:this(?: role| position| job)?|it|manager) is an? (?:(?!not\b)[\w-]+,? ){0,3}individual contributor\b/iu;

const SAYS_IT_HAS_NO_REPORTS =
  /\bindividual contributor\b|\b(?:no|without(?: any)?(?: formal)?|not have) (?:direct reports|people management)|\bnot (?:to )?(?:a |include |involve )?(?:people )?manag(?:e|ement|er|ing)\b/u;

const INDIVIDUAL_RULES: readonly (readonly [Level, RegExp])[] = [
  ["staff", /\b(?:staff|principal|distinguished)\b/u],
  ["senior", /\b(?:s[eê]nior|sr|snr|lead)\b/u],
  ["mid", /\b(?:mid[- ]level|intermediate)\b/u],
  [
    "junior",
    /\b(?:j[uú]nior|jr|associate|entry[- ]level|(?:new|university|recent|college) grad\w*|graduate|(?:early|emerging) (?:careers?|talent)|trainee|fellow(?:ship)?|residency|resident(?! (?:\w+ ){0,3}(?:architect|chef|consultant|engineer|manager)\b)|post-?doc\w*)\b/u,
  ],
];

const SALES_DEVELOPMENT =
  /\b(?:[sb]dr|(?:sales|business|account) development rep(?:resentative)?s?)\b/u;

const GRADES: Readonly<Record<string, Level>> = {
  1: "junior",
  2: "mid",
  3: "senior",
  4: "senior",
  i: "junior",
  ii: "mid",
  iii: "senior",
  iv: "senior",
  mid: "mid",
};

const GRADE = /\b(?:ii|iii|iv)\b/u;
const LAST_GRADE = /(?<=^|[\s-])(?:i|[1-4])$/u;

const SPAN = /\b([\w.]+?)\.?\s*(?:[/&+–—-]|\bor\b|\band\b|\bto\b)\s*(\w+)/gu;

const COUNTED = "zero one two three four five six seven eight nine ten".split(
  " "
);
const UNDER_TWENTY = String.raw`1?\d`;
const FIGURE = String.raw`(?<figure>${UNDER_TWENTY}|${COUNTED.join("|")})\s*(?:\(\d+\)\s*)?`;
const OF_SOMETHING_ELSE = String.raw`\s+(?:(?:of\s+(?:age|college|residen(?:ce|cy)|runway|tenure)|olds?|ago|ahead|out(?!\s+of))\b|in\s+business\b(?!\s+[\w&]))`;
const YEAR = String.raw`(?:years?|yrs?)\b(?!${OF_SOMETHING_ELSE})`;
const NOT_LIVED_OR_TO_COME = String.raw`(?<!\b(?:next|every|cover the past|up to)\s+|\b(?:lived|resid(?:ed|ing)|held|residen\w+ in the u\w+|co-?founders|our (?:\w+ )?(?:team|engineers)|we(?: have|['’]ve))\b[^.;:]{0,60})`;
const OR_MORE = String.raw`(?:\+|plus\b|or more\b|(?:-|–|—|to\b)\s*\w+\s*\+?)\s*${YEAR}`;
const OF_EXPERIENCE = String.raw`years?['’]?\s*\+?\s+(?:of\s+)?(?:[\w-]+\s+){0,4}?experience`;
const YEARS_ASKED = new RegExp(
  String.raw`\b(?=at least|minimum|${UNDER_TWENTY}|${COUNTED.join("|")})${NOT_LIVED_OR_TO_COME}(?:(?:at least|minimum(?: of)?)\s+${FIGURE}${YEAR}|${FIGURE}(?:${OR_MORE}|${OF_EXPERIENCE}))`,
  "iu"
);
const INSTEAD_OF_SOMETHING_EASIER = /\bor have (?:at least )?$/iu;
const YEAR_WORD = /(?:years?|yrs?)\b/giu;

const MOST_YEARS_OF_A_JUNIOR = 1;
const FEWEST_YEARS_OF_A_LEAD = 3;
const FEWEST_YEARS_OF_A_SENIOR = 5;

const yearsAsked = (description: string): number | undefined => {
  let searched = 0;
  for (const { index } of description.matchAll(YEAR_WORD)) {
    if (index >= searched) {
      const end = description.indexOf("\n", index);
      searched = end === -1 ? description.length : end;
      const asked = YEARS_ASKED.exec(
        description.slice(description.lastIndexOf("\n", index) + 1, searched)
      );
      if (asked) {
        const { figure = "" } = asked.groups ?? {};
        const counted = COUNTED.indexOf(figure.toLowerCase());
        const years = counted === -1 ? Number(figure) : counted;
        return INSTEAD_OF_SOMETHING_EASIER.test(
          asked.input.slice(0, asked.index)
        )
          ? undefined
          : years;
      }
    }
  }
  return undefined;
};

const describedLevel = (description: string): Level | undefined => {
  if (ENTRY_ROLE.test(description)) {
    return "junior";
  }
  const years = yearsAsked(description);
  if (years === undefined) {
    return /(?:^|[.!?]\s+|\n)(?:new|recent) grad(?:uate)?s (?:are )?welcome[!.]/imu.test(
      description
    )
      ? "junior"
      : undefined;
  }
  if (years <= MOST_YEARS_OF_A_JUNIOR) {
    return "junior";
  }
  return years >= FEWEST_YEARS_OF_A_SENIOR ? "senior" : "mid";
};

interface Title {
  readonly role: string;
  readonly text: string;
}

const read = (title: string): Title => {
  let text = title.toLowerCase();
  if (text.includes("principal(e)") && /\bsenior\b/u.test(text)) {
    text = text.replaceAll("principal(e)", "");
  }
  for (const phrase of NAMES_NO_LEVEL) {
    text = text.replace(phrase, "");
  }
  for (const [level, phrase] of NAMES_A_LEVEL) {
    text = text.replace(phrase, `${level}-level`);
  }
  return { role: leadPhrase(text).trim(), text };
};

const leadsPeople = (text: string, description: string) => {
  if (LEADS_PEOPLE.test(text)) {
    return true;
  }
  if (!MAY_LEAD_PEOPLE.test(text)) {
    return false;
  }
  const said = description.toLowerCase();
  return SAYS_IT_LEADS_PEOPLE.test(said) && !SAYS_IT_HAS_NO_REPORTS.test(said);
};

const named = (text: string) =>
  INDIVIDUAL_RULES.find(([, pattern]) => pattern.test(text))?.[0];

const graded = (word: string) => named(word) ?? GRADES[word];

const lowerOf = (one: Level, other: Level) =>
  LEVELS.indexOf(one) < LEVELS.indexOf(other) ? one : other;

const REQUIRED_EXPERIENCE =
  /\b(?:must have|requires?|at least|minimum(?: of)?) \d[^.\n]{0,80}\bexperience\b/iu;

const individual = ({ role, text }: Title, description: string) => {
  for (const span of text.matchAll(SPAN)) {
    const [first, last] = [graded(span[1] ?? ""), graded(span[2] ?? "")];
    if (first && last && !named(text.slice(0, span.index))) {
      return lowerOf(first, last);
    }
  }
  const explicit = named(text);
  if (explicit) {
    return explicit;
  }
  const grade = GRADES[(GRADE.exec(text) ?? LAST_GRADE.exec(role))?.[0] ?? ""];
  return grade === "junior" &&
    describedLevel(REQUIRED_EXPERIENCE.exec(description)?.[0] ?? "") ===
      "senior"
    ? "senior"
    : grade;
};

const directing = (text: string, description: string): Level => {
  const said = description.toLowerCase();
  if (SALES_DIRECTOR.test(text) && !LEADS_SELLERS.test(said)) {
    return "senior";
  }
  return LESSER_DIRECTOR.test(text) ||
    (/\bgeneral manager\b/u.test(text) && RUNS_A_SHOP.test(said))
    ? "manager"
    : "executive";
};

const stated = (title: Title, description: string) => {
  const { role, text } = title;
  if (INTERN.test(text)) {
    return "intern";
  }
  if (MAY_LEAD_PEOPLE.test(text)) {
    const remit = INDIVIDUAL_REMIT.exec(description);
    if (remit) {
      if (/\bdirector\b/u.test(text)) {
        return "senior";
      }
      return (
        individual(title, description) ??
        (/\bsenior\b/iu.test(remit[0]) ? "senior" : undefined)
      );
    }
  }
  if (
    EXECUTIVE_ROLE.test(role) ||
    (/\b(?:leader|manager|head|lead)\b/u.test(text) &&
      LEADS_DIRECTORS.test(description))
  ) {
    return "executive";
  }
  if (EXECUTIVE.test(text)) {
    return directing(text, description);
  }
  if (leadsPeople(text, description)) {
    return "manager";
  }
  return (
    individual(title, description) ??
    (SALES_DEVELOPMENT.test(role) ? "junior" : undefined)
  );
};

const LED = /^(?!.*\b(?:senior|sr|snr)\b).*\blead\b/u;
const ASSOCIATED = /\bassociate\b/u;

const settled = (level: Level, text: string, description: string): Level => {
  const isLead = level === "senior" && LED.test(text);
  if (!isLead && !(level === "junior" && ASSOCIATED.test(text))) {
    return level;
  }
  const years = yearsAsked(description);
  return years !== undefined && isLead === years < FEWEST_YEARS_OF_A_LEAD
    ? "mid"
    : level;
};

const mostOftenAskedOrMid = (
  peers: readonly { readonly asked: Level | undefined }[] = []
) => {
  let most: Level = "mid";
  let times = 0;
  for (const level of LEVELS) {
    const count = peers.filter(({ asked }) => asked === level).length;
    if (count > times) {
      most = level;
      times = count;
    }
  }
  return most;
};

export const classifyLevels = (
  postings: readonly { readonly description: string; readonly title: string }[]
): Level[] => {
  const placed = postings.map(({ description, title }) => {
    const titled = read(title);
    const level = stated(titled, description);
    return {
      asked: level ? undefined : describedLevel(description),
      level: level && settled(level, titled.text, description),
      role: titled.role,
    };
  });
  const ofRole = Map.groupBy(placed, ({ role }) => role);
  return placed.map(
    ({ asked, level, role }) =>
      level ?? asked ?? mostOftenAskedOrMid(ofRole.get(role))
  );
};
