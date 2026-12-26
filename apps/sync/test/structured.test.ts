import { describe, expect, it } from "@effect/vitest";

import { jobPostingsIn, stated } from "../src/ats/structured.ts";

const script = (json: string) =>
  `<script type="application/ld+json">${json}</script>`;

const read = (posting: object) => {
  const [posted] = jobPostingsIn(
    script(JSON.stringify({ "@type": "JobPosting", ...posting }))
  );
  return stated(posted ?? {});
};

const job = (title: string) => ({ "@type": "JobPosting", title });

const placed = (address: object) =>
  read({ jobLocation: { address } }).locations;

const names = (jobLocation: unknown) =>
  read({ jobLocation }).locations.map(({ name }) => name);

const pay = (value: object) =>
  read({ baseSalary: { currency: "USD", value } }).pay;

const described = (description: string) => read({ description }).description;

describe("jobPostingsIn", () => {
  it("finds every job on a page: alone, in a list, or in a graph beside other data", () => {
    expect(
      jobPostingsIn(
        [
          script(JSON.stringify(job("Alone"))),
          script("{ not json"),
          script(
            JSON.stringify([job("Listed"), { "@graph": [job("Graphed")] }])
          ),
        ].join("")
      ).map(({ title }) => title)
    ).toStrictEqual(["Alone", "Listed", "Graphed"]);
  });

  it("reads a job whose text breaks lines where JSON allows none", () => {
    expect(
      jobPostingsIn(script('{"@type":"JobPosting","title":"Lead\n Engineer"}'))
    ).toMatchObject([{ title: "Lead  Engineer" }]);
  });

  it("leaves out a field it cannot read and keeps the job", () => {
    expect(
      jobPostingsIn(
        script(
          '{"@type":"JobPosting","title":"Engineer","datePosted":7,"baseSalary":"good"}'
        )
      )
    ).toStrictEqual([{ "@type": "JobPosting", title: "Engineer" }]);
  });
});

describe("stated", () => {
  it("reads a place written as an address, as text or as several", () => {
    const berlin = {
      address: {
        addressCountry: { name: "Germany" },
        addressLocality: "Berlin",
      },
    };
    expect(names(berlin)).toStrictEqual(["Berlin, Germany"]);
    expect(names([berlin, { address: "Remote, US" }])).toStrictEqual([
      "Berlin, Germany",
      "Remote, US",
    ]);
  });

  it("keeps a country's code apart from the name, and is not named by a code alone", () => {
    expect(
      placed({ addressCountry: "IL", addressLocality: "Haifa" })
    ).toStrictEqual([
      { address: "Haifa, IL", country: "IL", name: "Haifa, IL" },
    ]);
    expect(placed({ addressCountry: "IL" })).toStrictEqual([
      { address: "", country: "IL", name: "" },
    ]);
  });

  it("reads pay written as text, and a single figure", () => {
    expect(
      pay({ maxValue: "180000", minValue: "150000", unitText: "YEAR" })
    ).toMatchObject([{ max: 180_000, min: 150_000 }]);
    expect(pay({ unitText: "YEAR", value: 90_000 })).toMatchObject([
      { max: 90_000, min: 90_000 },
    ]);
  });

  it("reads a description as HTML whether it is markup, escaped markup or plain text", () => {
    expect(described("<p>R&amp;D</p>")).toBe("<p>R&amp;D</p>");
    expect(described("&lt;p&gt;Build&lt;/p&gt;")).toBe("<p>Build</p>");
    expect(described("Build\nShip")).toBe("Build<p>Ship");
  });
});
