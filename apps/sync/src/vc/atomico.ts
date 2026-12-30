import { Effect, Schema } from "effect";

import { broken, inlined, maybe, parseJson } from "../http.ts";
import {
  investor,
  lookedUp,
  readPage,
  statusOf,
  withBoard,
} from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { NEXT_DATA } from "./next.ts";

const SITE = "https://atomico.com";
const PAGE = `${SITE}/partners`;
const firm = investor("Atomico", SITE);

const page = <A>(content: Schema.Codec<A, unknown>) =>
  Schema.Struct({ props: Schema.Struct({ pageProps: content }) });

const Directory = page(
  Schema.Struct({
    filteredContent: Schema.Struct({
      count: Schema.Int,
      data: Schema.NonEmptyArray(
        Schema.Struct({
          name: Schema.String,
          slug: Schema.String,
          status: Schema.Struct({ name: Schema.String }),
        })
      ),
    }),
  })
);

const partnerships = (url: string) =>
  inlined(url, NEXT_DATA, Directory).pipe(
    Effect.map(({ props }) => props.pageProps.filteredContent)
  );

const listed = Effect.gen(function* listed() {
  const first = yield* partnerships(PAGE);
  const last = Math.ceil(first.count / first.data.length);
  const { data, count } =
    last > 1 ? yield* partnerships(`${PAGE}?page=${last}`) : first;
  if (data.length !== count) {
    return yield* broken(
      PAGE,
      `Atomico listed ${data.length} of ${count} partnerships, so discovery would lose companies. Fix: check the final page of the directory.`
    );
  }
  return data.map(({ name, slug, status }) => ({
    name,
    key: `${PAGE}/${slug}`,
    status: statusOf(status.name),
    exited: status.name === "Exited",
  }));
});

const Detail = page(
  Schema.Struct({
    sidebar: Schema.Struct({
      socials: maybe(
        Schema.Struct({
          website: maybe(Schema.Struct({ url: Schema.String })),
        })
      ),
    }),
  })
);

const profile = Effect.fn("atomico.profile")(function* profile(url: string) {
  const { description, data } = yield* readPage(url, ($) => ({
    description: $('meta[name="description"]').attr("content"),
    data: $("#__NEXT_DATA__").text(),
  }));
  const { props } = yield* parseJson(url, Detail)(data);
  return {
    description,
    website: props.pageProps.sidebar.socials?.website?.url.trim(),
  };
});

export const atomico: VcConnector = {
  investor: firm,
  portfolio: withBoard(lookedUp(firm, listed, profile), getro(36_986)),
};
