import { unaddressed } from "./connector.ts";
import type { Location } from "./connector.ts";

const LABELLED =
  /^(?:job )?locations?(?:\(s\))?\s*[:—–-]?\s*(?![,&]|(?:and|detection|is|type)\b)(\S.{1,80}(?<!:))$/imu;

const LINES_BELOW = 5;
const LONGEST_LINE = 90;
const TERMS =
  /(?:full|part)[- ]?time|(?:remote|hybrid|on-?site|in[- ](?:office|person))(?!\p{L})/giu;
const BETWEEN_FACTS = /[·•∙|/⏱💼📍]/u;
const HEADING_OR_SENTENCE =
  /^(?:about|all|apply|back|join|locations?|mission|our|roles?|view|what|who|why|write)\b|[.:!?]$/iu;
const WORDS = /\p{L}[\p{L}'’.-]*/gu;
const LINKING_WORDS = new Set(
  "a and anywhere based day days in of office only or per preferred strongly the time to week within years zones".split(
    " "
  )
);
const NAMES_A_PLACE =
  /(?<!\p{L})(?:\p{Lu}\p{L}*\p{Ll}|(?:ANZ|APAC|EMEA|LATAM|NYC?|SF|UAE|UK|USA?)(?!\p{L}))/u;
const ANOTHER_FACT = /[\d:]|time$|\b(?:grad|internship)\b/iu;

export const isListOfFacts = (line: string) =>
  line.length <= LONGEST_LINE &&
  !HEADING_OR_SENTENCE.test(line) &&
  [...line.replaceAll(TERMS, "").matchAll(WORDS)].every(
    ([word]) => /^\p{Lu}/u.test(word) || LINKING_WORDS.has(word)
  );

const factsUnder = (heading: string, text: string) => {
  const lines = text.split("\n");
  const at = lines.indexOf(heading);
  return at === -1
    ? []
    : lines
        .slice(at + 1, at + 1 + LINES_BELOW)
        .filter((line) => line !== heading && isListOfFacts(line))
        .flatMap((line) => line.replaceAll(TERMS, "|$&|").split(BETWEEN_FACTS))
        .map((fact) => fact.trim())
        .filter((fact) => NAMES_A_PLACE.test(fact) && !ANOTHER_FACT.test(fact));
};

export const placesWritten = (
  heading: string,
  text: string
): readonly Location[] => {
  const labelled = LABELLED.exec(text)?.[1];
  return (labelled ? [labelled] : factsUnder(heading, text)).map(unaddressed);
};
