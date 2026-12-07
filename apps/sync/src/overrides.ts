import type { CompanyStatus } from "@portfolio/core/domain";

import type { BoardRef } from "./ats/connector.ts";

export const ALIASES: Readonly<Record<string, string>> = {
  "alloy.co": "alloy.com",
  "blackforestlabs.ai": "bfl.ai",
  "clara.com.mx": "clara.cc",
  "discordapp.com": "discord.com",
  "found.app": "found.com",
  "redditinc.com": "reddit.com",
  "thecoalition.com": "coalitioninc.com",
};

export const BOARDS: Readonly<Record<string, BoardRef>> = {
  "alloy.com": { ats: "greenhouse", board: "alloy" },
  "clara.cc": { ats: "greenhouse", board: "clara" },
  "coalitioninc.com": { ats: "greenhouse", board: "coalition" },
  "outbrain.com": { ats: "greenhouse", board: "teads1" },
  "plume.com": { ats: "greenhouse", board: "plume" },
  "reddit.com": { ats: "greenhouse", board: "reddit" },
};

export const CORRECTED_STATUSES: Readonly<Record<string, CompanyStatus>> = {
  "atari.com": "public",
  "bird.co": "acquired",
  "docker.com": "active",
  "interaction.co": "acquired",
  "paloaltonetworks.com": "public",
  "paypal.com": "public",
  "poke.cx": "acquired",
  "reddit.com": "public",
};
