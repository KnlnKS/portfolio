import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { workable } from "../src/ats/workable.ts";
import { memory, refuse, web } from "./support.ts";

const HOST = "https://apply.workable.com";

const job = (fields: object) => ({
  shortcode: "ABC",
  title: "Engineer",
  url: `${HOST}/j/ABC`,
  ...fields,
});

const page = (workplace: string, salary = "") =>
  `# Engineer\n\n**Workplace:** ${workplace}\n\n${salary}`;

const reading = (
  board: string,
  { jobs, pages }: { jobs: object[]; pages: Readonly<Record<string, string>> }
) =>
  workable.postings(board).pipe(
    Effect.provide([
      web(({ url }) => {
        if (url === `${HOST}/api/v1/widget/accounts/${board}?details=true`) {
          return Response.json({ jobs });
        }
        if (url === `${HOST}/j/ABC`) {
          return Object.defineProperty(new Response(""), "url", {
            value: `${HOST}/acme/j/ABC`,
          });
        }
        const text = pages[url.slice(HOST.length)];
        return text === undefined ? refuse(404) : new Response(text);
      }).layer,
      memory().layer,
    ])
  );

describe("workable", () => {
  it.effect(
    "lists the places a job shows, else the one it names, under every entry the feed repeats it in",
    Effect.fnUntraced(function* places() {
      const postings = yield* reading("acme", {
        jobs: [
          job({
            city: "Berlin",
            country: "Germany",
            locations: [
              { city: "Warsaw", country: "Poland", region: "Masovian" },
              { city: "Secret", country: "Nowhere", hidden: true },
            ],
          }),
          job({
            city: "Berlin",
            country: "Germany",
            shortcode: "DEF",
            state: "Berlin",
          }),
          job({
            city: "Paris",
            country: "France",
            locations: [{ city: "Paris", country: "France", hidden: true }],
          }),
        ],
        pages: { "/acme/jobs/view/ABC.md": "", "/acme/jobs/view/DEF.md": "" },
      });
      expect(postings.map(({ locations }) => locations)).toStrictEqual([
        [
          {
            address: "Warsaw, Masovian, Poland",
            name: "Warsaw, Masovian, Poland",
          },
          { address: "Paris, France", name: "Paris, France" },
        ],
        [{ address: "Berlin, Germany", name: "Berlin, Germany" }],
      ]);
    })
  );

  it.effect(
    "reads each job's workplace and pay from its own page",
    Effect.fnUntraced(function* pages() {
      const codes = ["A", "B", "C"];
      const postings = yield* reading("acme", {
        jobs: codes.map((shortcode) => job({ shortcode })),
        pages: {
          "/acme/jobs/view/A.md": page(
            "hybrid",
            "**Salary:** EUR 60,000–80,000"
          ),
          "/acme/jobs/view/B.md": page("on_site"),
          "/acme/jobs/view/C.md": page("remote"),
        },
      });
      expect(
        postings.map(({ pay, workplace }) => ({ pay, workplace }))
      ).toStrictEqual([
        {
          pay: [{ currency: "EUR", kind: "yearly", max: 80_000, min: 60_000 }],
          workplace: "hybrid",
        },
        { pay: [], workplace: "onsite" },
        { pay: [], workplace: "remote" },
      ]);
    })
  );

  it.effect(
    "finds the pages of an account known by its number under the name its jobs forward to",
    Effect.fnUntraced(function* numbered() {
      const [posting] = yield* reading("266069", {
        jobs: [job({})],
        pages: { "/acme/jobs/view/ABC.md": page("hybrid") },
      });
      expect(posting?.workplace).toBe("hybrid");
    })
  );
});
