/** `https://www.Stripe.com/jobs` → `stripe.com`. */
export const domainOf = (website: string) =>
  URL.parse(website.includes("://") ? website : `https://${website}`)
    ?.hostname.toLowerCase()
    .replace(/^www\./u, "");

/** Loose company-name equality: "Scale AI" matches "scale.ai" and "ScaleAI". */
export const squash = (value: string) =>
  value.toLowerCase().replaceAll(/[^a-z0-9]/gu, "");
