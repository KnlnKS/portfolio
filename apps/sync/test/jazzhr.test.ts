import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { jazzhr } from "../src/ats/jazzhr.ts";
import { memory, refuse, web } from "./support.ts";

const BOARD = "https://acme.applytojob.com/apply";

const listed = (id: string, title: string, place: string, department = "") => `
  <li class="list-group-item">
    <h3><a href="${BOARD}/${id}/${title}">
      ${title}  </a></h3>
    <ul>
      <li><i class='fa fa-map-marker'></i>${place}</li>
      ${department && `<li><i class='fa fa-sitemap'></i>${department}</li>`}
    </ul>
  </li>`;

const reading = (pages: Readonly<Record<string, string>>) =>
  jazzhr
    .postings("acme")
    .pipe(
      Effect.provide([
        web(({ url }) =>
          url in pages ? new Response(pages[url]) : refuse(404)
        ).layer,
        memory().layer,
      ])
    );

describe("jazzhr", () => {
  it.effect(
    "reads each listed job from its page, whether or not the page carries structured data",
    Effect.fnUntraced(function* board() {
      const posted = JSON.stringify({
        "@type": "JobPosting",
        baseSalary: {
          currency: "USD",
          value: { maxValue: 180_000, minValue: 150_000, unitText: "YEAR" },
        },
        datePosted: "2026-11-20",
        jobLocationType: "TELECOMMUTE",
      });
      const postings = yield* reading({
        [BOARD]: `<div class='jobs-list'><ul>
          ${listed("18jeNrTY61", "Analyst", "Remote", "Capital")}
          ${listed("ryX14TVvUZ", "Director", "Munich, Germany")}
        </ul></div>`,
        [`${BOARD}/18jeNrTY61/Analyst`]: `<div id="job-description">Lend</div><script type="application/ld+json">${posted}</script>`,
        [`${BOARD}/ryX14TVvUZ/Director`]: `<div id="job-description">Lead</div>`,
      });
      expect(postings).toStrictEqual([
        {
          department: "Capital",
          description: "Lend",
          id: "18jeNrTY61",
          locations: [{ address: "", name: "Remote" }],
          pay: [
            { currency: "USD", kind: "yearly", max: 180_000, min: 150_000 },
          ],
          postedAt: "2026-11-20",
          title: "Analyst",
          url: `${BOARD}/18jeNrTY61/Analyst`,
          workplace: "remote",
        },
        {
          department: "",
          description: "Lead",
          id: "ryX14TVvUZ",
          locations: [{ address: "", name: "Munich, Germany" }],
          pay: [],
          postedAt: undefined,
          title: "Director",
          url: `${BOARD}/ryX14TVvUZ/Director`,
          workplace: null,
        },
      ]);
    })
  );

  it.effect(
    "takes a career page that is switched off as a missing board",
    Effect.fnUntraced(function* inactive() {
      const error = yield* Effect.flip(
        reading({ [BOARD]: "<title>JazzHR - Inactive Career Page</title>" })
      );
      expect(error.status).toBe(404);
    })
  );
});
