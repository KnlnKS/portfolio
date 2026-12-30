import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { squash } from "../url.ts";
import {
  cardsIn,
  exitIn,
  investor,
  lookedUp,
  readPage,
  text,
  withBoard,
} from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { wordpress } from "./wordpress.ts";

const SITE = "https://menlovc.com";
const firm = investor("Menlo Ventures", SITE);

const Cards = Schema.Struct({ data: Schema.String });
const Post = Schema.Struct({
  link: Schema.String,
  title: Schema.Struct({ rendered: Schema.String }),
});

const directory = fetchJson(`${SITE}/wp-json/menlovc/v1/portfolio`, Cards).pipe(
  Effect.map(({ data }) =>
    cardsIn(data, '[data-module="card-company"]', (card) => ({
      description: card.find(".body-small").first().text().trim(),
      name: card.find("h3.h5").text().trim(),
      status: exitIn(card.find(".js-company-card .wysiwyg-section").text()),
      website: card.find("a.portfolio-details-link").attr("href"),
    }))
  )
);

const listed = Effect.gen(function* listed() {
  const [cards, posts] = yield* Effect.all(
    [directory, wordpress(SITE, "portfolios", "link,title", Post)],
    { concurrency: "unbounded" }
  );
  const shown = new Set(cards.map(({ name }) => squash(name)));
  const extras = posts
    .map(({ link, title }) => ({ key: link, name: text(title.rendered) }))
    .filter(({ name }) => !shown.has(squash(name)));
  const profiles = yield* lookedUp(firm, Effect.succeed(extras), (url) =>
    readPage(url, ($) => ({
      description: $(".detail-portfolio-card .body-small")
        .first()
        .text()
        .trim(),
      status: exitIn($('h2:contains("Milestones") + ul').text()),
      website: $("a.portfolio-details-text").first().attr("href"),
    }))
  );
  return [...cards, ...profiles];
});

export const menlo: VcConnector = {
  investor: firm,
  portfolio: withBoard(listed, getro(767)),
};
