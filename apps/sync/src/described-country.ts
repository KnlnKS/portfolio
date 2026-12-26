const UNITED_STATES = String.raw`(?:the )?(?:(?:continental|contiguous) )?(?:[Uu]nited ?[Ss]tates|U\.S\.|USA?\b)`;
const LIVING = String.raw`(?:based|live|living|located|physically present|resid(?:e|ents?|ing))(?: anywhere)? (?:in|of|within) ${UNITED_STATES}`;
const NOR_ELSEWHERE = String.raw`(?!(?:,? (?:&|and|or)|,|/) ?(?:the )?[A-Z])`;
const OPEN_THERE = new RegExp(
  `(?:${[
    String.raw`\b(?:[Aa]uthori[sz](?:ed|ation)|[Ee]ligib(?:le|ility)|[Pp]ermitted|[Rr]ight) to (?:legally )?work(?: legally)?(?: full[- ]time)?(?: remotely)? (?:with)?in ${UNITED_STATES}`,
    String.raw`(?<!\b(?:[Ff]or|[Ii]f|[Mm]anager for this) )\b(?:[Aa]pplicants?|[Cc]andidates?|[Mm]ust|[Pp]osition|[Rr]ole)\b(?!['’]s)[^.\n]{0,60}\b${LIVING}`,
    String.raw`\b(?:[Aa]nywhere|[Rr]emote(?:ly)?(?: (?:from|position|role))?) (?:with)?in ${UNITED_STATES}`,
  ].join("|")})${NOR_ELSEWHERE}`,
  "u"
);

export const describedCountry = (description: string) =>
  OPEN_THERE.test(description) ? "United States" : null;
