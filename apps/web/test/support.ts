import type { JobGroups } from "@portfolio/core/domain";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { Data } from "../src/data.ts";

const ORIGIN = "https://site.example";

export const site = (files: Readonly<Record<string, BodyInit>>) => {
  const asked: string[] = [];
  const client = HttpClient.make((request, url) =>
    Effect.sync(() => {
      const path = url.href.replace(`${ORIGIN}/data/`, "");
      const file = files[path];
      asked.push(path);
      return HttpClientResponse.fromWeb(
        request,
        file === undefined
          ? new Response(null, { status: 404 })
          : new Response(file)
      );
    })
  );
  return {
    asked,
    layer: Data.layer(Effect.succeed(ORIGIN)).pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, client))
    ),
  };
};

export const KEY = "ramp-1";

export const found: JobGroups = {
  companies: 1,
  counts: {
    fn: [],
    investors: [],
    level: [],
    pay: [],
    status: [],
    workplace: [],
  },
  groups: [
    {
      company: {
        domain: "ramp.com",
        investors: [],
        logo: true,
        name: "Ramp",
        slug: "ramp",
      },
      rows: [
        {
          fn: null,
          key: KEY,
          level: null,
          location: "",
          posted: 0,
          salary: "",
          title: "Engineer",
          url: "https://jobs.ashbyhq.com/ramp/1",
          workplace: "onsite",
        },
      ],
      total: 1,
    },
  ],
  jobs: 1,
};
