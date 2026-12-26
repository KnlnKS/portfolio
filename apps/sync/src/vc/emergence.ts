import {
  investor,
  lookedUp,
  readPage,
  statusOf,
  withBoard,
} from "./connector.ts";
import type { Profile, VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { webflow } from "./webflow.ts";

const SITE = "https://www.emcap.com";
const firm = investor("Emergence", SITE);

const listed = webflow(
  `${SITE}/portfolio`,
  ".portfolio-grid",
  'a[href^="/portfolio/"]',
  () => ({ name: "" })
);

const page = (url: string) =>
  readPage(url, ($): Profile => ({
    name: $("h1").first().text().trim(),
    status: statusOf(
      $('.opacity-30 p:contains("Status")')
        .closest(".margin-bottom")
        .next("p")
        .text()
    ),
  }));

export const emergence: VcConnector = {
  investor: firm,
  portfolio: withBoard(lookedUp(firm, listed, page), getro(164)),
};
