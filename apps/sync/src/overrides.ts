import type { CompanyStatus } from "@portfolio/core/domain";

import type { BoardRef } from "./ats/connector.ts";

export const ALIASES: Readonly<Record<string, string>> = {
  "alloy.co": "alloy.com",
  "blackforestlabs.ai": "bfl.ai",
  "clara.com.mx": "clara.cc",
  "discordapp.com": "discord.com",
  "found.app": "found.com",
  "interaction.co": "poke.cx",
  "redditinc.com": "reddit.com",
  "thecoalition.com": "coalitioninc.com",
};

export const BOARDS: Readonly<Record<string, BoardRef>> = {
  "alloy.com": { ats: "greenhouse", board: "alloy" },
  "clara.cc": { ats: "greenhouse", board: "clara" },
  "coalitioninc.com": { ats: "greenhouse", board: "coalition" },
  "plume.com": { ats: "greenhouse", board: "plume" },
};

export const CORRECTED_STATUSES: Readonly<Record<string, CompanyStatus>> = {
  "docker.com": "active",
  "poke.cx": "exited",
  "untether.ai": "inactive",
};

export const WEBSITES: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  "radical-ventures": {
    "https://radical.vc/portfolio/untether-ai/": "untether.ai",
  },
  "scale-venture-partners": {
    "https://www.scalevp.com/portfolio/airspace-technologies": "airspace.com",
    "https://www.scalevp.com/portfolio/archipelago": "onarchipelago.com",
    "https://www.scalevp.com/portfolio/comet": "comet.ml",
    "https://www.scalevp.com/portfolio/honeycomb": "honeycomb.io",
    "https://www.scalevp.com/portfolio/regie-ai": "regie.ai",
    "https://www.scalevp.com/portfolio/sixfold": "sixfold.ai",
  },
};
