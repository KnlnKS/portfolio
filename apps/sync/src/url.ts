/** `https://www.Stripe.com/jobs` → `stripe.com`. */
export const domainOf = (website: string) =>
  URL.parse(website.includes("://") ? website : `https://${website}`)
    ?.hostname.toLowerCase()
    .replace(/^www\./u, "");

/** Loose company-name equality: "Scale AI" matches "scale.ai" and "ScaleAI". */
export const squash = (value: string) =>
  value
    .toLowerCase()
    .replace(/[\s,.]+(?:inc|llc|ltd|corp|co)\.?$/u, "")
    .replaceAll(/[^a-z0-9]/gu, "");

// Hosts many companies share: a "website" there is a profile or a
// placeholder, not a domain.
const SHARED =
  /^(?:(?:[a-z]+\.)?(?:linkedin|twitter|x|facebook|instagram|crunchbase|medium|youtube|notion|angel|wellfound)\.(?:com|co|site|so)|apps\.apple\.com|play\.google\.com|t\.me|linktr\.ee|domain\.com)$/u;

/** The domain that identifies a company, if its website is really its own. */
export const companyDomain = (website: string | undefined) => {
  const domain = website ? domainOf(website) : undefined;
  return domain && domain.includes(".") && !SHARED.test(domain)
    ? domain
    : undefined;
};
