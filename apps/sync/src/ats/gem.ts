import { classifyWorkplace } from "@portfolio/core/classify";
import { Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { BOARD_SLUG, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const Place = maybe(Schema.Struct({ name: maybe(Schema.String) }));

const Posts = Schema.Array(
  Schema.Struct({
    absolute_url: Schema.String,
    content: maybe(Schema.String),
    departments: maybe(
      Schema.Array(Schema.Struct({ name: maybe(Schema.String) }))
    ),
    employment_type: maybe(Schema.String),
    first_published_at: maybe(Schema.String),
    id: Schema.String,
    location: Place,
    location_type: maybe(Schema.String),
    offices: maybe(Schema.Array(Schema.Struct({ location: Place }))),
    title: Schema.String,
  })
);

type Post = (typeof Posts.Type)[number];

const placesOf = ({ location, offices }: Post) => {
  const named = (offices ?? []).flatMap(
    (office) => office.location?.name ?? []
  );
  return named.length > 0 ? [...new Set(named)] : [location?.name ?? ""];
};

export const gem: AtsConnector = {
  ats: "gem",
  find: (html) =>
    matches(
      html,
      new RegExp(
        String.raw`(?:jobs\.gem\.com|api\.gem\.com/job_board/v0)/(?!gem/embed\b)${BOARD_SLUG}`,
        "giu"
      )
    ),
  postings: (board) =>
    fetchJson(
      `https://api.gem.com/job_board/v0/${board}/job_posts/`,
      Posts
    ).pipe(
      Effect.map((posts) =>
        posts.map((post) => ({
          department: post.departments?.[0]?.name ?? "",
          description: post.content ?? "",
          employment: post.employment_type ?? "",
          id: post.id,
          locations: placesOf(post).map((place) => unaddressed(place)),
          pay: [],
          postedAt: post.first_published_at,
          title: post.title,
          url: post.absolute_url,
          workplace: classifyWorkplace(
            (post.location_type ?? "").replaceAll("_", " ")
          ),
        }))
      )
    ),
};
