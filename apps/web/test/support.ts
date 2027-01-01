import type { JobGroups, JobRow } from "@portfolio/core/domain";
import { Effect } from "effect";

import { Data, dataUrl } from "../src/data.ts";

export const site = (files: Readonly<Record<string, BodyInit>>) => {
  const asked: string[] = [];
  const send = (url: string) => {
    const path = url.replace(dataUrl(""), "");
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

const posting = (key: string): JobRow => ({
  key,
  location: "",
  posted: 0,
  requisition: `ramp:${key}`,
  salary: "",
  title: "Engineer",
  url: `https://jobs.ashbyhq.com/ramp/${key}`,
  workplace: "onsite",
});

export const listing = (
  key: string,
  ...others: readonly string[]
): JobGroups => ({
  companies: 1,
  without: {},
  counts: {
    days: {},
    fn: {},
    investors: {},
    level: {},
    only: { saved: 0, hidden: 0 },
    pay: {},
    places: {},
    status: {},
    workplace: {},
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
      rows: [[posting(key), ...others.map(posting)]],
      total: 1,
    },
  ],
  jobs: 1 + others.length,
});

export const found = listing(KEY);
