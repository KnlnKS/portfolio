import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { careers } from "../src/ats/careers.ts";
import { Reading } from "../src/board.ts";
import { openBoards } from "../src/last-read.ts";
import { isOpening } from "../src/openings.ts";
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

const jobsListed = careers
  .postings(BOARD)
  .pipe(Effect.map((pages) => pages.filter(({ title }) => isOpening(title))));

const reading = (pages: Readonly<Record<string, string>>) =>
  jobsListed.pipe(Effect.provide([site(pages).layer, memory().layer]));

const answering = (status: number) =>
  jobsListed.pipe(
    Effect.provide([
      web(({ url }) => {
        if (url.endsWith("/welder")) {
          return refuse(status);
        }
        return new Response(
          url === BOARD
            ? links("/careers/engineer", "/careers/welder")
            : page("Rocket Engineer", JOB)
        );
      }).layer,
      memory().layer,
    ])
  );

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

  it.effect.each([
    ["Benefits", JOB],
    ["Rocket Engineer", "Ada tells her story. You have to apply yourself."],
    [`The crew: ${"engineer, ".repeat(12)}and more`, JOB],
    ["Hire Rocket Engineers", JOB],
    ["Oslo Engineer Meetup", JOB],
    ["9 Lessons from an Engineering Manager", JOB],
    ["Rocket Engineer career map", JOB],
    ["Applicant and Contractor Privacy Notice", JOB],
    ["Scale your Engineer skills", JOB],
    ["Future Rocket Engineer roles", JOB],
    ["Product Manager", `This is placeholder text. ${JOB}`],
  ] as const)(
    "takes no page for a job when it is headed %s",
    ([heading, text]) =>
      Effect.gen(function* others() {
        expect(
          yield* reading({
            [BOARD]: links("/careers/other"),
            [`${CAREERS}/other`]: page(heading, text),
          })
        ).toStrictEqual([]);
      })
  );

  it.effect(
    "takes the title a page without a main heading gives itself, once",
    Effect.fnUntraced(function* titled() {
      const other = "<h2>Welder</h2>";
      expect(
        yield* reading({
          [BOARD]: links("/careers/pilot", "/careers/cook"),
          [`${CAREERS}/cook`]: `<title>Acme</title>${page("<b>Ship Engineer</b><i>Ship Engineer</i>", JOB, 2)}${other}`,
          [`${CAREERS}/pilot`]: `<title>Rocket Engineer | Acme</title>${other}${page("Rocket Engineer", JOB, 2)}`,
        })
      ).toMatchObject([
        { title: "Rocket Engineer" },
        { title: "Ship Engineer" },
      ]);
    })
  );

  it.effect.each([
    ["Location: Oslo, Norway", "Oslo, Norway"],
    ["Location — Oslo", "Oslo"],
    ["Location</p><p>Oslo", "Oslo"],
    ["Location and How to Apply"],
    ["Location, Hours and Travel</p><p>Location: Oslo", "Oslo"],
    ["Oslo, Norway · Full-time", "Oslo, Norway"],
    [
      "Engineering | Oslo or Bergen | Remote",
      "Engineering",
      "Oslo or Bergen",
      "Remote",
    ],
    ["Hybrid (Oslo)", "Hybrid", "(Oslo)"],
    ["Fulltime</p><p>UK</p><p>5 Years", "UK"],
    ["New Grad</p><p>Spring Internship</p><p>Oslo", "Oslo"],
    ["Rocket Engineer</p><p>View Open Roles</p><p>Oslo", "Oslo"],
    ["Rockets fly from Oslo"],
    ["Rockets Fly High!</p><p>Oslo", "Oslo"],
    ["Locations Available:</p><p>Oslo", "Oslo"],
    [
      "We fly.</p><p>We land.</p><p>We dock.</p><p>We sail.</p><p>We moor.</p><p>Oslo",
    ],
    [`${"Rocket ".repeat(13)}Oslo`],
  ] as const)("reads the place in %s", ([text, ...places]) =>
    Effect.gen(function* placed() {
      const [job] = yield* reading({
        [BOARD]: links("/careers/engineer"),
        [`${CAREERS}/engineer`]: page(
          "Rocket Engineer",
          `${text}</p><p>Your role needs years of skills. Apply.`
        ),
      });
      expect(job?.locations.map(({ name }) => name)).toStrictEqual(places);
    })
  );

  it.effect.each([
    "We are no longer hiring for this role.",
    "This position has been filled.",
    "Status: Closed",
    "Lorem ipsum",
  ])("leaves out a job whose page says %s", (notice) =>
    Effect.gen(function* closed() {
      expect(
        yield* reading({
          [BOARD]: links("/careers/engineer"),
          [`${CAREERS}/engineer`]: page(
            "Rocket Engineer",
            `${notice}</p><p>${JOB}`
          ),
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
        const boards = yield* openBoards(20_000);
        const ref = { ats: "careers", board: BOARD } as const;
        yield* boards.read("Acme", ref);
        yield* boards.read("Acme", ref);
      }).pipe(Effect.provide([layer, memory().layer, Reading.layer]));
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
        [BOARD]: [
          links("/careers/pilot"),
          posted({ title: "Pilot", url: `${CAREERS}/pilot` }),
          posted({ title: "Welder", url: "https://apply.acme.com/1" }),
        ].join(""),
        [`${CAREERS}/pilot`]: `${posted({ description: "Fly.", title: "Pilot" })}${page("Pilot", JOB)}`,
      });
      expect(postings.map(({ title, url }) => ({ title, url }))).toStrictEqual([
        { title: "Pilot", url: `${CAREERS}/pilot` },
        { title: "Welder", url: "https://apply.acme.com/1" },
      ]);
      expect(postings[0]?.description).toContain("build rockets");
    })
  );

  it.effect(
    "goes on to each next page of its own listing",
    Effect.fnUntraced(function* paged() {
      const { asked, layer } = site({
        [BOARD]: links(
          "/careers/pilot",
          "https://jobs.other.com/careers/openings?page=2",
          "?page=2",
          "?page=9",
          "/blog?page=2"
        ),
        [`${BOARD}/page/3/`]: links("/careers/welder", "?page=1"),
        [`${BOARD}?page=2`]: links(
          "/careers/pilot",
          "/careers/openings/page/3/"
        ),
      });
      yield* careers
        .postings(BOARD)
        .pipe(Effect.provide([layer, memory().layer]));
      expect(asked.map(({ url }) => url)).toStrictEqual([
        BOARD,
        `${BOARD}?page=2`,
        `${BOARD}/page/3/`,
        `${CAREERS}/pilot`,
        `${CAREERS}/welder`,
      ]);
    })
  );

  it.effect(
    "leaves out a job whose page is refused, and fails when a page is out of order",
    Effect.fnUntraced(function* refused() {
      expect(yield* answering(403)).toMatchObject([
        { title: "Rocket Engineer" },
      ]);
      expect(yield* Effect.flip(answering(500))).toMatchObject({ status: 500 });
    })
  );
});
