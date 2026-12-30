import { oneLine } from "@portfolio/core/text";

const NO_OPENINGS = [
  /^(?:(?:sample|test|dummy|placeholder|example|template)(?: (?:job|posting|position|role|opening))?(?: \d+)?$|default template|position [\d-]+$)|\bupdate title$|\btestt+$|\btrabaja con nosotros\b|\bjob template$|\(template\)$/u,
  /^(?:(?:join|únete|are you interested in)\b|open (?:position|role)s?$|(?:all )?other (?:position|role)s$|something else$|wildcard\b|opportunistic\b|resume drop\b|career(?:s?(?: at\b|@)| opportunities at\b))/u,
  /(?<!\b(?:of|director,|manager,) )\btalent (?:communit(?:y|ies)|network|pipeline|pool)\b(?! (?:manage|lead))|\btalent database\b|\bjoin our (?:bench|community)\b/u,
  /\b(?:general|open|speculative|spontaneous|unsolicited|opportunistic)(?: job)? applications?\b|\bgeneral (?:appl(?:y|icants?)|consideration|inquir(?:y|ies)|interest|opportunit(?:y|ies)|roles|submissions?)\b/u,
  /\bfuture (?:[\w-]+ ){0,2}(?:considerations?|openings?|opportunit(?:y|ies)|positions?|roles?)\b|\bfuture mission assignments\b/u,
  /\b(?:can|could|did|do)n?['’]?t (?:find|see)\b(?! your city)|\bnot seeing\b|\bnot listed here\b|\b(?:in touch|let['’]s connect|keep me in mind|stay on our radar|shoot your shot|pitch us)\b/u,
  /\b(?:expressions? of|express your|register(?: your)?|submit your) interest\b|^(?:i['’]m )?interested in\b/u,
  /\b(?:bring|build|craft|create|make|name|pitch|propose|shape) (?:us )?(?:on )?(?:an? |your )(?:own )?(?:job|role)\b|^create your own\b|\bdream job\b|\byour role here\b/u,
  /\b(?:add|send us|submit) (?:a|your) (?:cv|resume)\b|\bresume (?:submission|submittal)\b|\bcareer fair\b|\balways look(?:ing)? for\b/u,
  /\bbancos? de talentos\b|\binitiativbewerbung\b|^initiative application$|\bcandidatures? spontanée|\bbanque de candidatures\b|인재풀|オープン(?:ポジション|エントリー)|キャリア登録|カジュアル面談/u,
];

export const isOpening = (title: string) => {
  const said = oneLine(title).toLowerCase();
  return said !== "" && !NO_OPENINGS.some((pattern) => pattern.test(said));
};

export const hasOpening = (jobs: readonly { readonly title: string }[]) =>
  jobs.some(({ title }) => isOpening(title));
