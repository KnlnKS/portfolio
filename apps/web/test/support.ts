import type { JobGroups } from "@portfolio/core/domain";
import { Effect } from "effect";

import { Data } from "../src/data.ts";

export const site = (files: Readonly<Record<string, BodyInit>>) => {
  const asked: string[] = [];
  const send = (url: string) => {
    const path = url.replace("/data/", "");
    const file = files[path];
    asked.push(path);
    return Promise.resolve(
      file === undefined
        ? new Response(null, { status: 404 })
        : new Response(file)
    );
  };
  return { asked, layer: Data.layer(Effect.succeed(send)) };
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
          key: KEY,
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
