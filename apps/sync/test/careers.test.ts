import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { careers } from "../src/ats/careers.ts";
import { memory, refuse, web } from "./support.ts";

const CAREERS = "https://www.acme.com/careers";
const BOARD = `${CAREERS}/openings`;

const page = (heading: string, text: string, level = 1) =>
  `<nav>Apply your skills</nav><h${level}>${heading}</h${level}><p>${text}</p>`;

const JOB =
  "Your role is to build rockets.</p><p>Location: Oslo, Norway</p><p>You have years of practice. Apply today.";

const posted = (posting: object) =>
  `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", ...posting })}</script>`;

const links = (...paths: readonly string[]) =>
  paths.map((path) => `<a class="job" href="${path}">Role</a>`).join("");

const site = (pages: Readonly<Record<string, string>>) =>
  web(({ url }) => {
    const html = pages[url];
    return html === undefined
      ? refuse(404)
      : Object.defineProperty(new Response(html), "url", { value: url });
  });

const reading = (pages: Readonly<Record<string, string>>) =>
  careers
    .postings(BOARD)
    .pipe(Effect.provide([site(pages).layer, memory().layer]));

describe("careers", () => {
  it.effect(
    "reads the jobs its careers page links, by their structured data or by what the page says",
    Effect.fnUntraced(function* jobs() {
      const description = "We launch. ".repeat(60);
      const postings = yield* reading({
        [BOARD]: links("/careers/pilot", "/careers/engineer#apply"),
        [`${CAREERS}/engineer`]: page("Rocket Engineer", JOB, 3),
        [`${CAREERS}/pilot`]: posted({
          datePosted: "2026-12-01",
          description,
          title: "Pilot &amp; Navigator",
        }),
      });
      expect(postings).toMatchObject([
        {
          description,
          postedAt: "2026-12-01",
          title: "Pilot & Navigator",
          url: `${CAREERS}/pilot`,
        },
        {
          description:
            "Rocket Engineer<p>Your role is to build rockets.<p>Location: Oslo, Norway<p>You have years of practice. Apply today.",
          locations: [{ address: "", name: "Oslo, Norway" }],
          title: "Rocket Engineer",
          url: `${CAREERS}/engineer`,
        },
      ]);
    })
  );

  it.effect(
    "takes no page for a job unless its heading is a role and it speaks of duties, needs and applying",
    Effect.fnUntraced(function* others() {
      expect(
        yield* reading({
          [BOARD]: links(
            "/careers/benefits",
            "/careers/ada",
            "/careers/crew",
            "/careers/hire-engineers"
          ),
          [`${CAREERS}/ada`]: page(
            "Rocket Engineer",
            "Ada tells her story. You have to apply yourself."
          ),
          [`${CAREERS}/benefits`]: page("Benefits", JOB),
          [`${CAREERS}/crew`]: page(
            `Our crew: ${"engineer, ".repeat(12)}and more`,
            JOB
          ),
          [`${CAREERS}/hire-engineers`]: page("Hire Rocket Engineers", JOB),
        })
      ).toStrictEqual([]);
    })
  );

  it.effect(
    "asks for a page once, whether or not it was a job",
    Effect.fnUntraced(function* once() {
      const { asked, layer } = site({
        [BOARD]: links("/careers/benefits", "/careers/engineer"),
        [`${CAREERS}/benefits`]: page("Benefits", "Snacks."),
        [`${CAREERS}/engineer`]: page("Rocket Engineer", JOB),
      });
      yield* Effect.gen(function* twice() {
        yield* careers.postings(BOARD);
        expect(yield* careers.postings(BOARD)).toHaveLength(1);
      }).pipe(Effect.provide([layer, memory().layer]));
      expect(asked.map(({ url }) => url)).toStrictEqual([
        BOARD,
        `${CAREERS}/benefits`,
        `${CAREERS}/engineer`,
        BOARD,
      ]);
    })
  );

  it.effect(
    "follows links under a careers path of its own site only",
    Effect.fnUntraced(function* followed() {
      const { asked, layer } = site({
        [BOARD]: links(
          "/careers/openings?team=crew",
          "/jobs",
          "/blog/engineer",
          "/network-security/engineer",
          "https://careers.acme.com/engineer",
          "https://jobs.other.com/engineer",
          "/open-roles/engineer"
        ),
      });
      yield* careers
        .postings(BOARD)
        .pipe(Effect.provide([layer, memory().layer]));
      expect(asked.map(({ url }) => url)).toStrictEqual([
        BOARD,
        "https://careers.acme.com/engineer",
        "https://www.acme.com/open-roles/engineer",
      ]);
    })
  );

  it.effect(
    "reads jobs its careers page itself describes, and what a job page says when its data says little",
    Effect.fnUntraced(function* thin() {
      const postings = yield* reading({
        [BOARD]: `${links("/careers/pilot")}${posted({ title: "Welder", url: "https://apply.acme.com/1" })}`,
        [`${CAREERS}/pilot`]: `${posted({ description: "Fly.", title: "Pilot" })}${page("Pilot", JOB)}`,
      });
      expect(postings.map(({ title, url }) => ({ title, url }))).toStrictEqual([
        { title: "Pilot", url: `${CAREERS}/pilot` },
        { title: "Welder", url: "https://apply.acme.com/1" },
      ]);
      expect(postings[0]?.description).toContain("build rockets");
    })
  );
});
