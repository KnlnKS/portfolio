import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { careers, careersListings } from "../src/ats/careers.ts";
import { listings } from "../src/ats/listings.ts";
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

const searchRow = (city: string) =>
  `<table><tr data-job-url="/jobs/${city}"><td><a href="/jobs/${city}">Security Analyst</a></td><td class="job-search-results-location">${city}</td><td class="job-search-results-workplace-types">Hybrid</td></tr></table>`;

describe("listings", () => {
  it.effect(
    "keeps the job link and separates the office from the schedule on employer cards",
    Effect.fnUntraced(function* cards() {
      const provision = "https://provision.com/careers";
      const games = "https://supersolid.com/careers";
      const solar = "https://smarthelio.com/careers/";
      const form = "smarthelio-25040394.hs-sites-eu1.com/engineer";
      const pages = site({
        [provision]:
          '<a href="/careers/engineer"><p>Software Engineer</p><p>Hybrid · Toronto · 3 days/week in office</p></a>',
        [games]:
          '<section class="careers--grid"><div><h4>Producer, Live Ops</h4><p class="sub">Hybrid / London Office</p><a href="/careers/producer">View Details</a></div></section>',
        [solar]: `<div class="wpb_row row-inner"><h2>Performance Engineer</h2><h4>Noida, India</h4><a href="http://${form}">Apply</a></div><div class="wpb_row row-inner"><h2>Join our team</h2></div>`,
      });
      const jobs = yield* Effect.forEach(
        [provision, games, solar],
        listings.postings
      ).pipe(Effect.provide(pages.layer));
      expect(
        jobs
          .flat()
          .map((j) => [j.url, j.locations.map((l) => l.name), j.workplace])
      ).toEqual([
        [`${provision}/engineer`, ["Toronto"], "hybrid"],
        [`${games}/producer`, ["London"], "hybrid"],
        [`https://${form}`, ["Noida, India"], null],
      ]);
    })
  );
  it.effect(
    "does not retire open jobs on an interstitial with a success status",
    Effect.fnUntraced(function* interstitial() {
      const url = "https://smarthelio.com/careers/";
      const result = yield* listings
        .postings(url)
        .pipe(
          Effect.provide(
            site({ [url]: "<title>One moment, please...</title>" }).layer
          ),
          Effect.result
        );
      expect(result._tag).toBe("Failure");
    })
  );

  it.effect(
    "ignores lookalike company culture cards without a position link",
    Effect.fnUntraced(function* positions() {
      const url = "https://www.beryl8.com/en/careers/working-with-us";
      const cards = ["Thrive in our culture", "Technical Developer"].map(
        (title, i) =>
          `<div class="card"><h5 class="card__title">${title}</h5><a href="${i ? "/en/careers/positions/20" : "/values"}">Read more</a></div>`
      );
      const jobs = yield* listings
        .postings(url)
        .pipe(Effect.provide(site({ [url]: cards.join("") }).layer));
      expect(jobs.map((job) => job.title)).toEqual(["Technical Developer"]);
    })
  );
  it.effect(
    "reads a directly linked Lever job even when it is absent from the public list",
    Effect.fnUntraced(function* detail() {
      const url = "https://edera.dev/careers";
      const link = "https://jobs.lever.co/edera/abc";
      const [posting] = yield* listings.postings(url).pipe(
        Effect.provide(
          site({
            [url]: `<div class="careers-list_item"><div class="text-weight-medium"><p>Director</p></div><a href="${link}">Details</a></div>`,
            [link]:
              '<div class="posting-categories"><div class="location">Seattle, WA</div><div class="workplaceTypes">Remote</div></div>',
          }).layer
        )
      );
      expect(posting).toMatchObject({
        url: link,
        requisition: link,
        locations: [{ name: "Seattle, WA" }],
        workplace: "remote",
      });
    })
  );
  it.effect(
    "reads location and working mode from the detail when the index carries only a title",
    Effect.fnUntraced(function* listingPlaces() {
      const url = "https://www.floodmapp.com/careers";
      const [posting] = yield* listings.postings(url).pipe(
        Effect.provide(
          site({
            [url]:
              '<div><div><p>Account Executive</p></div><div><a href="/sales">Learn more</a></div></div>',
            "https://www.floodmapp.com/sales":
              "<nav><p>Products</p><p>Case Studies</p></nav><h2>Account Executive</h2><p>USA</p><p>Remote - Full-time</p>",
          }).layer
        )
      );
      expect(posting).toMatchObject({
        locations: [{ name: "USA" }],
        workplace: "remote",
      });
    })
  );
  it.effect(
    "reads job rows across pages and keeps distinct locations even for the same title",
    Effect.fnUntraced(function* cards() {
      const url = "https://careers.rapid7.com/jobs/search";
      const postings = yield* listings.postings(url).pipe(
        Effect.provide(
          site({
            [url]: `${searchRow("Chicago")}<a href="?page=2">Next</a>`,
            [`${url}?page=2`]: searchRow("London"),
          }).layer
        )
      );
      expect(postings).toMatchObject([
        {
          title: "Security Analyst",
          workplace: "hybrid",
          locations: [{ name: "Chicago" }],
        },
        {
          url: "https://careers.rapid7.com/jobs/London",
          locations: [{ name: "London" }],
        },
      ]);
    })
  );
  it.effect(
    "points applicants to the employer when application links are email only",
    Effect.fnUntraced(function* email() {
      const url = "https://www.outlit.ai/careers";
      const postings = yield* listings.postings(url).pipe(
        Effect.provide(
          site({
            [url]:
              '<article><h3>Founding Engineer</h3><a href="mailto:hiring@example.com">Introduce yourself</a></article><article><h3>Company news</h3></article>',
          }).layer
        )
      );
      expect(postings).toMatchObject([{ title: "Founding Engineer", url }]);
    })
  );
});

describe("careers", () => {
  it.effect(
    "takes corporate vacancies from open departments, never household ads or navigation links",
    Effect.fnUntraced(function* employer() {
      const origin = "https://www.care.com";
      const board = `${origin}/careers`;
      const marketplace = {
        url: `${origin}/child-care-jobs`,
        html: posted({ title: "Nanny", url: `${origin}/jobs/1` }),
      };
      const team = `${origin}/vis/careers/department/engineering`;
      const job = `${origin}/vis/careers/job/abc`;
      const company = site({
        [board]: `<a href="/vis/careers/department/finance">Finance</a><a href="${team}">Engineering</a><a href="${team}">Engineering <span>2 openings</span></a>`,
        [team]: `<a href="/vis/careers/location/austin-tx">Austin, TX</a><a href="${job}"><span>Sr. Software Engineer</span><span>Austin, TX</span></a><a href="/vis/careers/job/closed">Principal Engineer Austin, TX</a><a href="/jobs/123">Babysitting</a>`,
        [job]: page("Sr. Software Engineer", "This is a hybrid role."),
      });
      const jobs = yield* careers
        .postings(board)
        .pipe(Effect.provide([company.layer, memory().layer]));
      expect(jobs).toMatchObject([
        {
          url: job,
          title: "Sr. Software Engineer",
          locations: [{ name: "Austin, TX" }],
        },
      ]);
      expect(careersListings([marketplace])).toEqual([]);
    })
  );

  it.effect(
    "rejects an unreadable department that advertises live openings",
    Effect.fnUntraced(function* unreadable() {
      const board = "https://www.care.com/careers";
      const team = "https://www.care.com/vis/careers/department/engineering";
      const result = yield* careers.postings(board).pipe(
        Effect.provide([
          site({
            [board]: `<a href="${team}">Engineering 1 opening</a>`,
            [team]: "<title>Try again later</title>",
          }).layer,
          memory().layer,
        ]),
        Effect.result
      );
      expect(result._tag).toBe("Failure");
    })
  );
  it.effect(
    "keeps inline roles with their own application controls and ignores adjacent marketing cards",
    Effect.fnUntraced(function* cards() {
      const postings = yield* reading({
        [BOARD]: `
    <div><div>Full time Remote</div><h3>Engineering &amp; Product</h3><p>Build infrastructure.</p><button>Apply</button><button>View role</button></div>
    <div><div>Full time On-site</div><h3>Customer Success</h3><p>Help clients.</p><button>Apply</button><button>View role</button></div>
    <div><h3>Our culture</h3><p>Work together.</p><button>Apply</button></div>`,
      });
      expect(postings).toMatchObject([
        { title: "Engineering & Product", workplace: "remote", url: BOARD },
        { title: "Customer Success", workplace: "onsite", url: BOARD },
      ]);
    })
  );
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
          identifier: { "@type": "PropertyValue", value: "REQ-78" },
          title: "Pilot &amp; Navigator",
        }),
      });
      expect(postings).toMatchObject([
        {
          description,
          postedAt: "2026-12-01",
          requisition: "REQ-78",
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

it.effect(
  "carries each listing location to its own detail unless the detail has a place",
  () =>
    Effect.gen(function* listingPlaces() {
      const role = page(
        "Rocket Engineer",
        "Your role is to build rockets. You have years of practice. Apply today."
      );
      const jobs = yield* reading({
        [BOARD]: `<a href="/careers/a"><h3>Engineer</h3><p id="one-location">Remote - Americas</p></a>
      <a href="/careers/b"><div><h3>Engineer</h3></div><p>Toronto, Canada · Miami, FL</p></a>
      <li data-location="Poland"><a href="/careers/c">Engineer</a></li>
      <a href="/careers/d"><span class="Jobs_location__abc">London, UK</span></a>
      <a href="/careers/e"><h3>Engineer</h3><p>Join our team</p></a>`,
        [`${CAREERS}/a`]: role,
        [`${CAREERS}/b`]: role,
        [`${CAREERS}/c`]: role,
        [`${CAREERS}/d`]: role,
        [`${CAREERS}/e`]: page("Rocket Engineer", JOB),
      });
      expect(
        jobs.map(({ locations }) => locations.map(({ name }) => name))
      ).toStrictEqual([
        ["Remote - Americas"],
        ["Toronto, Canada", "Miami, FL"],
        ["Poland"],
        ["London, UK"],
        ["Oslo, Norway"],
      ]);
    })
);
