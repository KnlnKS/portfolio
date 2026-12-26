import { cardsOn, investor, withBoard } from "./connector.ts";
import type { ListedStatus, VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITE = "https://sapphireventures.com";

const FILTERS: readonly (readonly [string, ListedStatus])[] = [
  ["filter__ma", "acquired"],
  ["filter__ipo", "public"],
  ["filter__private", "private"],
];

export const sapphireStatus = (classes = "") =>
  FILTERS.find(([filter]) => classes.split(" ").includes(filter))?.[1];

const listed = cardsOn(
  `${SITE}/companies/`,
  "li:has(.companies-v2-list-items-title)",
  (card) => ({
    description: card.find(".companies-v2-list-items-text").text().trim(),
    name: card.find("h3").text().trim(),
    status: sapphireStatus(card.attr("class")),
    website: card.find(".companies-v2-list-items-back > a").attr("href"),
  })
);

export const sapphire: VcConnector = {
  investor: investor("Sapphire Ventures", SITE),
  portfolio: withBoard(listed, getro(199)),
};
