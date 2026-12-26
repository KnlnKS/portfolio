import { oneLine } from "@portfolio/core/text";

const NO_OPENINGS = [
  /^(?:(?:sample|test|dummy|placeholder|example|template)(?: (?:job|posting|position|role|opening))?$|default template)|\bjob template$|\(template\)$/u,
  /^(?:(?:join|únete)\b|open (?:position|role)s?$|(?:all )?other (?:position|role)s$|something else$|wildcard\b|opportunistic\b|resume drop\b|careers?(?: at\b|@))/u,
  /(?<!\b(?:of|director,|manager,) )\btalent (?:communit(?:y|ies)|network|pipeline|pool)\b(?! (?:manage|lead))|\btalent database\b|\bjoin our (?:bench|community)\b/u,
  /\b(?:general|open|speculative|spontaneous|unsolicited|opportunistic)(?: job)? applications?\b|\bgeneral (?:appl(?:y|icants?)|consideration|inquir(?:y|ies)|interest|opportunit(?:y|ies)|roles|submissions?)\b/u,
  /\bfuture (?:[\w-]+ ){0,2}(?:considerations?|openings?|opportunit(?:y|ies)|positions?|roles?)\b|\bfuture mission assignments\b/u,
  /\b(?:can|could|did|do)n?['’]?t (?:find|see)\b(?! your city)|\bnot seeing\b|\bnot listed here\b|\b(?:in touch|let['’]s connect|keep me in mind|stay on our radar|shoot your shot|pitch us)\b/u,
  /\b(?:expressions? of|express your|register your|submit your) interest\b|^(?:i['’]m )?interested in\b/u,
  /\b(?:bring|build|craft|create|make|name|pitch|propose|shape) (?:us )?(?:on )?(?:an? |your )(?:own )?(?:job|role)\b|^create your own\b|\bdream job\b|\byour role here\b/u,
  /\b(?:add|submit) (?:a|your) resume\b|\bresume (?:submission|submittal)\b|\bcareer fair\b|\balways look(?:ing)? for\b/u,
  /\bbancos? de talentos\b|\binitiativbewerbung\b|\bcandidatures? spontanée|\bbanque de candidatures\b|인재풀|オープン(?:ポジション|エントリー)|キャリア登録/u,
];

export const isOpening = (title: string) => {
  const said = oneLine(title).toLowerCase();
  return !NO_OPENINGS.some((pattern) => pattern.test(said));
};
