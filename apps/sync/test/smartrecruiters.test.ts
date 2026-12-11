import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { smartrecruiters } from "../src/ats/smartrecruiters.ts";
import { memory, serving } from "./support.ts";

const API = "https://api.smartrecruiters.com/v1/companies/acme/postings";
const OPENINGS = 150;

const openings = Array.from({ length: OPENINGS }, (_, at) => ({
  id: String(at),
  name: `Role ${at}`,
}));

describe("smartrecruiters", () => {
  it.effect(
    "reads every page of a company's postings and each posting's ad once",
    Effect.fnUntraced(function* pages() {
      const store = memory();
      const site = serving({
        [`${API}?limit=100&offset=0`]: {
          content: openings.slice(0, 100),
          totalFound: OPENINGS,
        },
        [`${API}?limit=100&offset=100`]: {
          content: openings.slice(100),
          totalFound: OPENINGS,
        },
        ...Object.fromEntries(
          openings.map(({ id }) => [
            `${API}/${id}`,
            {
              jobAd: {
                sections: {
                  jobDescription: { text: "<p>Build</p>", title: "The job" },
                },
              },
            },
          ])
        ),
      });
      const read = smartrecruiters
        .postings("acme")
        .pipe(Effect.provide([site.layer, store.layer]));
      const postings = yield* read;
      yield* read;
      expect(postings).toHaveLength(OPENINGS);
      expect(postings[0]?.description).toBe("<h3>The job</h3><p>Build</p>");
      expect(site.asked.filter(({ url }) => url === `${API}/0`)).toHaveLength(
        1
      );
    })
  );
});
