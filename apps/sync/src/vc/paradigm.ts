import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

export const paradigmBoard = {
  origin: "https://jobs.paradigm.xyz",
  board: "paradigm-xyz",
};
const SITE = "https://www.paradigm.xyz";
const ENTRY = /^- \[(.+)\]\((.+?)\)(?: — (.+))?$/gmu;
const TOKEN = /\s*\([A-Z]+\)$/u;

export const paradigmCompanies = (markdown: string) => [
  ...new Map(
    [...markdown.matchAll(ENTRY)].map(
      ([, name = "", website = "", description]) => [
        website,
        {
          description,
          name: name.trim().replace(TOKEN, ""),
          website,
        } satisfies PortfolioCompany,
      ]
    )
  ).values(),
];

export const paradigm: VcConnector = {
  investor: investor("Paradigm", SITE),
  portfolio: withBoard(
    fetchText(`${SITE}/investments.md`).pipe(Effect.map(paradigmCompanies)),
    consider(paradigmBoard.origin, paradigmBoard.board)
  ),
};
