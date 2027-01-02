import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { yc } from "../src/ats/yc.ts";
import { memory, refuse, web } from "./support.ts";

const SITE = "https://www.workatastartup.com";
const page = (props: object) =>
  new Response(
    `<div data-page="${JSON.stringify({ props }).replaceAll('"', "&quot;")}"></div>`
  );

describe("yc", () => {
  it.effect(
    "lists a company's jobs from its page and describes each from the job's own",
    Effect.fnUntraced(function* jobs() {
      const [posting] = yield* yc.postings("acme").pipe(
        Effect.provide([
          web(({ url }) => {
            if (url === `${SITE}/companies/acme`) {
              return page({
                company: {
                  jobs: [
                    {
                      id: 7,
                      location: "San Francisco, CA, US / Remote (US)",
                      salaryRange: "$120K - $180K",
                      title: "Engineer",
                    },
                  ],
                },
              });
            }
            return url === `${SITE}/jobs/7`
              ? page({ job: { descriptionHtml: "<p>Build & ship</p>" } })
              : refuse(404);
          }).layer,
          memory().layer,
        ])
      );
      expect(posting).toMatchObject({
        description: "<p>Build & ship</p>",
        id: "7",
        locations: [
          { name: "San Francisco, CA, United States" },
          { name: "Remote (United States)" },
        ],
        pay: [{ currency: "USD", kind: "yearly", max: 180_000, min: 120_000 }],
        url: `${SITE}/jobs/7`,
      });
    })
  );

  it.effect(
    "spells out the country codes a place ends with, which are also states'",
    Effect.fnUntraced(function* places() {
      const [posting] = yield* yc.postings("acme").pipe(
        Effect.provide([
          web(({ url }) =>
            url === `${SITE}/companies/acme`
              ? page({
                  company: {
                    jobs: [
                      {
                        id: 7,
                        location:
                          "Gurugram, HR, IN / DL, IN / Munich, Bavaria, DE / IN / Remote (US; CA) / Remote (Bengaluru, KA, IN; Delhi, IN; DL, IN) / San Jose, CA",
                        title: "Engineer",
                      },
                    ],
                  },
                })
              : page({ job: {} })
          ).layer,
          memory().layer,
        ])
      );
      expect(posting?.locations.map(({ name }) => name)).toStrictEqual([
        "Gurugram, India",
        "India",
        "Munich, Bavaria, Germany",
        "India",
        "Remote (United States; Canada)",
        "Remote (Bengaluru, India; Delhi, India; India)",
        "San Jose, CA",
      ]);
    })
  );

  it("finds a company's YC jobs page, never its YC profile alone", () => {
    expect(
      yc.find(`
        <a href="https://www.workatastartup.com/companies/acme">Jobs</a>
        <a href="https://www.ycombinator.com/companies/beta/jobs">Jobs</a>
        <a href="https://www.ycombinator.com/companies/gamma">Backed by YC</a>
      `)
    ).toStrictEqual(["acme", "beta"]);
  });
});
