import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { dover } from "../src/ats/dover.ts";
import { memory, serving } from "./support.ts";

const API = "https://jobs.dover.com/api/v1";
const PAGE = "545c34b3-ffe3-4794-b26b-8e3ab2701f93";

describe("dover", () => {
  it.effect(
    "reads a board known by its careers page's id, and links jobs under the page's name",
    Effect.fnUntraced(function* byId() {
      const [posting] = yield* dover.postings(PAGE).pipe(
        Effect.provide([
          serving({
            [`${API}/careers-page/${PAGE}`]: { id: PAGE, slug: "diffuse-bio" },
            [`${API}/job-groups/${PAGE}/job-groups`]: [
              { jobs: [{ id: "j1", title: "Scientist" }] },
            ],
            [`${API}/inbound/application-portal-job/j1`]: {},
          }).layer,
          memory().layer,
        ])
      );
      expect(posting?.url).toBe("https://jobs.dover.com/diffuse-bio/j1");
    })
  );
});
