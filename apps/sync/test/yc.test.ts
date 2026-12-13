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
                      jobType: "Full-time",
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
        locations: [{ name: "San Francisco, CA, US" }, { name: "Remote (US)" }],
        pay: [{ currency: "USD", max: 180_000, min: 120_000 }],
        url: `${SITE}/jobs/7`,
      });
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
