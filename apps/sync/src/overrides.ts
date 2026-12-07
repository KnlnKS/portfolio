import type { CompanyStatus } from "@portfolio/core/domain";

import type { BoardRef } from "./ats/connector.ts";

// Corrections to what investors' sites say, each checked by hand. Keyed by
// the domain a company is listed under.

/** Other domains a company is listed under, folded into its main one. */
export const ALIASES: Readonly<Record<string, string>> = {
  "alloy.co": "alloy.com",
  "blackforestlabs.ai": "bfl.ai",
  "clara.com.mx": "clara.cc",
  "discordapp.com": "discord.com",
  "found.app": "found.com",
  "redditinc.com": "reddit.com",
  "thecoalition.com": "coalitioninc.com",
};

/** Boards several same-named companies claim, given to the one whose jobs they list. */
export const BOARDS: Readonly<Record<string, BoardRef>> = {
  "alloy.com": { ats: "greenhouse", board: "alloy" },
  "clara.cc": { ats: "greenhouse", board: "clara" },
  "coalitioninc.com": { ats: "greenhouse", board: "coalition" },
  "plume.com": { ats: "greenhouse", board: "plume" },
  "reddit.com": { ats: "greenhouse", board: "reddit" },
};

/** Statuses the sites have wrong, with what they recorded instead. */
export const CORRECTED_STATUSES: Readonly<Record<string, CompanyStatus>> = {
  // Warner's purchase in 1976; Atari SA is listed in Paris.
  "atari.com": "public",
  // Bought out of bankruptcy by Third Lane Mobility in 2024.
  "bird.co": "acquired",
  // Mirantis bought Docker Enterprise in 2019; Docker itself is independent.
  "docker.com": "active",
  // Companies it bought are listed under its domain.
  "paloaltonetworks.com": "public",
  // eBay's purchase in 2002, not the 2015 spin-off.
  "paypal.com": "public",
  // Condé Nast's purchase in 2006; public since 2024.
  "reddit.com": "public",
};
