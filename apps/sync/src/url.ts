export const domainOf = (website: string) =>
  URL.parse(
    website.includes("://") ? website : `https://${website}`
  )?.hostname.replace(/^www\./u, "");

export const isWithin = (website: string, site: string) => {
  const host = domainOf(website);
  return host === site || host?.endsWith(`.${site}`) === true;
};

export const squash = (value: string) =>
  value
    .toLowerCase()
    .replace(/[\s,.]+(?:inc|llc|ltd|corp|co)\.?$/u, "")
    .replaceAll(/[^a-z0-9]/gu, "");

const NOT_A_COMPANY =
  /^(?:(?:[a-z]+\.)?(?:linkedin|twitter|x|facebook|instagram|crunchbase|medium|youtube|notion|angel|wellfound)\.(?:com|co|site|so)|apps\.apple\.com|(?:docs|drive|forms|play|sites)\.google\.com|forms\.gle|t\.me|linktr\.ee|(?:domain|company)\.com)$/u;

export const companyDomain = (website: string | undefined) => {
  const domain = website ? domainOf(website) : undefined;
  return domain && domain.includes(".") && !NOT_A_COMPANY.test(domain)
    ? domain
    : undefined;
};
