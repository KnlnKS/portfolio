import { describe, expect, it } from "@effect/vitest";
import type { Place } from "@portfolio/core/places";
import { Schema } from "effect";

import { unaddressed } from "../src/ats/connector.ts";
import type { Posting } from "../src/ats/connector.ts";
import { newestOfEach, placed, prepare } from "../src/normalize.ts";

const posted = (posting: Partial<Posting>): Posting => ({
  department: "",
  description: "",
  id: "1",
  locations: [],
  pay: [],
  title: "Engineer",
  url: "https://jobs.example/1",
  workplace: null,
  ...posting,
});

const normalized = (
  posting: Partial<Posting>,
  places: readonly Place[] = [],
  countrywide = false
) =>
  prepare([posted(posting)], 0).map((job) =>
    placed(() => ({ countrywide, currencies: [], places }), job)
  )[0];

const role = (title: string, department = "", ...places: Place[]) =>
  normalized({ department, title }, places)?.role;

const teamed = (team?: string) =>
  normalized({
    department: "Careers Engineering",
    team,
    title: "Strategic Projects Lead",
  })?.fn;

const PERTH = ["Oceania", "Australia", "Western Australia", "Perth, Australia"];
const KOLKATA = ["Asia", "India", "West Bengal", "Kolkata, India"];
const PORTLAND = ["North America", "United States", "Oregon", "Portland, OR"];

const placesOf = (title: string, ...names: readonly string[]) =>
  prepare(
    [posted({ title, locations: names.map((name) => unaddressed(name)) })],
    0,
    "Fallback"
  ).flatMap((job) =>
    placed(
      (locations) => ({
        countrywide: false,
        currencies: [],
        places: locations.map(({ name }) => name.split(" › ")),
      }),
      job
    ).places.map((place) => place.join(" › "))
  );

it.each([
  ["JR-0105374", "JR-0105374"],
  ["JR-0105374-2", "JR-0105374"],
  ["JR10038178-1", "JR10038178"],
  ["R3406-26-1", "R3406-26"],
  ["JR_02341-2", "JR_02341"],
  ["202612-131520-1", "202612-131520"],
])(
  "keeps the same Workday identity from a cached path ending %s through a refresh",
  (suffix, requisition) => {
    const id = `/job/Reston/Engineer_${suffix}`;
    const url = `https://workday.wd5.myworkdayjobs.com/Workday${id}`;
    const cached = normalized({ id, url });
    const fresh = normalized({ id, url, requisition });
    expect(cached?.requisition).toBe(fresh?.requisition);
    expect(normalized({ id, url, requisition: "custom" })?.requisition).toBe(
      "custom"
    );
  }
);

describe("placed", () => {
  it.each([
    [
      "Major Account Executive, Toronto",
      "A seller based in Toronto with established relationships.",
      "Toronto",
    ],
    [
      "Account Executive (Financial Services - Toronto)",
      "As our Executive for Financial Services in Toronto, you'll launch our market.",
      "Toronto",
    ],
    [
      "APAC Vendor Lead, Ads - Sydney",
      "This role is based in Sydney.",
      "Sydney",
    ],
    ["Sales Manager - London", "Our headquarters are in London.", undefined],
  ])(
    "only replaces a conflicting feed when the job confirms its title location in %s",
    (title, description, city) => {
      expect(
        prepare(
          [
            posted({
              title,
              description,
              locations: [unaddressed("United States")],
            }),
          ],
          0
        )[0]?.seat
      ).toEqual(city ? [unaddressed(city)] : []);
    }
  );
  it("uses a workplace-qualified city when the board omits it", () => {
    expect(placesOf("Engineer (Hybrid, Bangalore)")).toEqual(["Bangalore"]);
  });
  it("keeps both offices on the same requisition for separate local pay bands", () => {
    const jobs = prepare(
      [
        posted({
          title: "Lead (Berlin or New York)",
          description: "Based in Berlin (or New York) · Hybrid",
          locations: [unaddressed("Berlin")],
        }),
      ],
      0
    );
    expect(
      jobs.map(({ locations, job }) => [locations[0]?.name, job.requisition])
    ).toEqual([
      ["Berlin", "1"],
      ["New York", "1"],
    ]);
  });

  it("pairs each city with its own arrangement when the feed names only one", () => {
    const jobs = prepare(
      [
        posted({
          description:
            "<p>Chicago (Hybrid) or New York City (Remote) · Global remit</p>",
          locations: [unaddressed("Chicago")],
        }),
      ],
      0
    );
    expect(
      jobs.map(({ locations, workplace }) => [locations[0]?.name, workplace])
    ).toEqual([
      ["Chicago", "hybrid"],
      ["New York City", "remote"],
    ]);
  });

  it("distinguishes a split schedule from remote flexibility in a title", () => {
    expect(
      normalized({
        title: "Nurse Practitioner – Remote flexibility",
        description:
          "This is a hybrid full-time role based in our Sutter Office.",
      })?.workplace
    ).toBe("hybrid");
  });

  it("takes the reporting location from a role, skipping the employer's address", () => {
    const [job] = prepare(
      [
        posted({
          description:
            "Based in Boston, MA, we design products. Based in Rochester, NY, and reporting to our COO, you will lead the business.",
          locations: [unaddressed("United States")],
        }),
      ],
      0
    );
    expect(job?.seat).toEqual([unaddressed("Rochester, NY")]);
    expect(job?.workplace).toBeNull();
  });

  it("uses a mandatory full week at a specific office over a generic remote tag", () => {
    const [prepared] = prepare(
      [
        posted({
          description:
            "The position requires 5 days on-site in our Mountain View, CA headquarters.",
          locations: [unaddressed("Remote (US)")],
        }),
      ],
      0
    );
    expect(prepared?.workplace).toBe("onsite");
    expect(prepared?.seat).toStrictEqual([unaddressed("Mountain View, CA")]);
  });
  it.each([
    [
      "Job Location: Kabwe About the role: You will support our branches.",
      "Kabwe",
    ],
    [
      "We seek a manager based in Tampa, FL to own broker relationships.",
      "Tampa, FL",
    ],
  ])("reads a role-specific base from %s", (description, expected) => {
    expect(prepare([posted({ description })], 0)[0]?.seat).toEqual([
      unaddressed(expected),
    ]);
  });

  it("recovers the stated hiring regions when the board gives only a placeholder", () => {
    const [job] = prepare(
      [
        posted({
          description:
            "This role is open to multiple locations across North America and Europe (including CA, NYC, & WA).",
        }),
      ],
      0
    );
    expect(job?.otherwiseIn.map((x) => x.name)).toEqual([
      "North America",
      "Europe",
    ]);
  });

  it("keeps the primary base and supplier options for a travel role lacking a feed location", () => {
    const [job] = prepare(
      [
        posted({
          description:
            "This role is based in Costa Mesa (or open to you being based at or around our supplier sites, ie. Arkansas, Louisiana, Kentucky) but lives on the road.",
        }),
      ],
      0
    );
    expect(job?.otherwiseIn.map(({ name }) => name)).toEqual([
      "Costa Mesa",
      "Arkansas",
      "Louisiana",
      "Kentucky",
    ]);
  });
  it("places a posting in the country its description hires in only when its locations name no place, and never as countrywide for it", () => {
    const hires = "<p>Candidates must be based in the United States.</p>";
    expect(
      prepare(
        [
          posted({ description: hires, locations: [unaddressed("Perth")] }),
          posted({ description: hires }),
          posted({}),
        ],
        0
      )
        .map((job) =>
          placed(
            (locations) => ({
              countrywide: locations.length > 0,
              currencies: [],
              places: locations.map(({ name }) => [name]),
            }),
            job
          )
        )
        .map(({ places, workplace }) => [places, workplace])
    ).toStrictEqual([
      [[["Perth"]], "remote"],
      [[["United States"]], "onsite"],
      [[], "onsite"],
    ]);
  });

  it.each([
    ["Analyst (Madrid based)", "Madrid"],
    ["Analyst - Madrid based", "Madrid"],
    ["Analyst (Remote, based in Madrid)", "Madrid"],
    ["Analyst (Relocation to Madrid)", "Madrid"],
  ])(
    "places %s where its title says, not where its board does",
    (title, at) => {
      expect(placesOf(title, "Rome")).toStrictEqual([at]);
    }
  );

  it.each([
    "Value-Based Care Lead",
    "Engineer, Model-Based Design",
    "Account Based Marketing Lead",
  ])("reads no place in %s", (title) => {
    expect(placesOf(title, "Rome")).toStrictEqual(["Rome"]);
  });

  it("tells two countries of one region apart", () => {
    expect(
      placesOf("Analyst (Europe › Spain based)", "Europe › Italy")
    ).toStrictEqual(["Europe › Spain"]);
  });

  it("keeps a board's place inside the one its title names", () => {
    expect(placesOf("Analyst (Spain based)", "Spain › Madrid")).toStrictEqual([
      "Spain › Madrid",
    ]);
  });

  it("takes the place given for the company when neither says", () => {
    expect(placesOf("Analyst")).toStrictEqual(["Fallback"]);
    expect(placesOf("Analyst", "Rome")).toStrictEqual(["Rome"]);
  });
});

describe("normalize", () => {
  it("takes off a title what the board added in copying the posting", () => {
    expect(
      ["Copy of Copy Lead", "Copy Lead (copy)", "Copy Lead"].map(
        (title) => normalized({ title })?.title
      )
    ).toStrictEqual(["Copy Lead", "Copy Lead", "Copy Lead"]);
    expect(normalized({ title: "Director, Brand (Copy)" })?.title).toBe(
      "Director, Brand (Copy)"
    );
  });

  it("reads a title a board escaped as the title it stands for", () => {
    expect(normalized({ title: "R&amp;D Lead &#8211; EMEA" })?.title).toBe(
      "R&D Lead – EMEA"
    );
  });

  it("dates a posting only by what its board says, and never after now", () => {
    expect(
      [undefined, "not a date", "1970-01-01T05:00:00Z", 1e12].map(
        (postedAt) => normalized({ postedAt })?.postedAtMillis
      )
    ).toStrictEqual([null, null, 0, 0]);
  });

  it("files a title under one role whatever its case and spacing, and apart in another department", () => {
    expect(role(" Software  engineer", "R&D")).toBe(
      role("Software Engineer", "r&d ")
    );
    expect(role("Software Engineer", "Sales")).not.toBe(
      role("Software Engineer", "R&D")
    );
  });

  it.each([
    ["Area Collections Executive", "Corporate Risk", "", "finance"],
    [
      "Associate Vice President",
      "",
      "Managing the end-to-end sales process.",
      "sales",
    ],
    ["CR Agent", "", "Hledáme Customer Relations Agenta", "customer"],
    ["Sales Associate", "Retail", "", "retail"],
    [
      "Senior Manager, Supplier Performance",
      "Customer Operations",
      "",
      "operations",
    ],
    ["Engagement Advisor", "Customer Operations", "", "customer"],
  ])(
    "resolves %s with the posting's context",
    (title, department, description, expected) => {
      expect(normalized({ title, description, department })?.fn).toBe(expected);
    }
  );

  it("reads a function from the posting's team before its department", () => {
    expect([
      teamed("Delivery Operations"),
      teamed("Benchmarks"),
      teamed(),
    ]).toStrictEqual(["operations", "engineering", "engineering"]);
  });

  it("gives each posting of a board the level the board's descriptions imply", () => {
    const jobs = prepare(
      [
        posted({
          description: "<ul><li><b>7+</b> years of experience</li></ul>",
          id: "1",
        }),
        posted({ description: "<p>Ship things</p>", id: "2" }),
      ],
      0
    );
    expect(jobs.map(({ job }) => job.level)).toStrictEqual([
      "senior",
      "senior",
    ]);
  });

  it("takes a job's workplace from its board, then its places, then its title, then its description, then whether it names only whole countries and is no trade, else on-site, and an on-site one from a description of a hybrid week too", () => {
    const hybrid = "<p>You will spend three days a week in our office.</p>";
    expect(
      [
        normalized({ description: hybrid, workplace: "remote" }),
        normalized({
          description: hybrid,
          locations: [{ address: "", name: "Remote - US" }],
        }),
        normalized({
          locations: [{ address: "", name: "Ann Arbor, MI - Onsite" }],
          title: "Manager, Remote Rider Assistance",
        }),
        normalized({ description: hybrid }, [], true),
        normalized({ description: "<p>#LI-Hybrid</p>" }),
        normalized({ title: "Senior Distributed Systems Engineer" }),
        normalized({ description: "<p>This is not a remote role.</p>" }),
        normalized({}, [["North America", "United States"]], true),
        normalized(
          { title: "Field Service Technician" },
          [["North America", "United States"]],
          true
        ),
        normalized({ locations: [{ address: "", name: "Berlin" }] }),
        normalized({ description: hybrid, workplace: "onsite" }),
        normalized({
          description: hybrid,
          locations: [{ address: "", name: "Ann Arbor, MI - Onsite" }],
        }),
      ].map((job) => job?.workplace)
    ).toStrictEqual([
      "remote",
      "remote",
      "onsite",
      "hybrid",
      "hybrid",
      "onsite",
      "onsite",
      "remote",
      "onsite",
      "onsite",
      "hybrid",
      "hybrid",
    ]);
  });

  it("files a title under one role whatever place of its own it ends with", () => {
    expect([
      role("Clinical Provider (Kolkata, India)", "", KOLKATA),
      role("Regional Manager - Portland, OR", "", PORTLAND),
      role("Key Holder, Perth, #407", "", PERTH),
      role("Field Rep | Greater Perth Area", "", PERTH),
    ]).toStrictEqual([
      role("Clinical Provider (Perth, Australia)", "", PERTH),
      role("Regional Manager", "", KOLKATA),
      role("Key Holder"),
      role("Field Rep"),
    ]);
    for (const [named, plain] of [
      [role("Engineer - Remote", "", PERTH), role("Engineer")],
      [role("Engineer (Platform)", "", PERTH), role("Engineer")],
      [role("Engineer - Portland, OR", "", PERTH), role("Engineer")],
      [role("Engineer, Perth Platform", "", PERTH), role("Engineer")],
    ]) {
      expect(named).not.toBe(plain);
    }
  });
});

describe("newestOfEach", () => {
  it.prop(
    "keeps the newest equivalent ad per requisition regardless of place order",
    {
      rows: Schema.Array(
        Schema.Struct({
          backwards: Schema.Boolean,
          both: Schema.Boolean,
          requisition: Schema.Literals(["1", "2", "3"]),
          postedAt: Schema.NullOr(Schema.Literals([1, 2, 3])),
          title: Schema.Literals(["Engineer", "engineer", "Designer"]),
          workplace: Schema.Literals(["remote", "hybrid"]),
        })
      ),
    },
    ({ rows }) => {
      const jobs = rows.flatMap(({ backwards, both, postedAt, ...row }, id) => {
        const two = backwards ? [PERTH, PORTLAND] : [PORTLAND, PERTH];
        const job = normalized(
          { ...row, id: String(id), url: String(id) },
          both ? two : [PERTH]
        );
        return job ? [{ ...job, postedAtMillis: postedAt }] : [];
      });
      const same = (a: number, b: number) =>
        rows[a]?.title.toLowerCase() === rows[b]?.title.toLowerCase() &&
        rows[a]?.requisition === rows[b]?.requisition &&
        rows[a]?.workplace === rows[b]?.workplace &&
        rows[a]?.both === rows[b]?.both;
      const when = (id: number) => rows[id]?.postedAt ?? 0;
      const newest = rows.flatMap((_, id) =>
        rows.some(
          (__, other) =>
            same(id, other) &&
            (when(other) > when(id) || (when(other) === when(id) && other > id))
        )
          ? []
          : [String(id)]
      );
      expect(new Set(newestOfEach(jobs).map(({ url }) => url))).toStrictEqual(
        new Set(newest)
      );
    },
    { arbitrary: { size: 12 } }
  );
});

it("omits interest forms when hiring is paused but keeps regional exclusions", () => {
  const descriptions = [
    "NOTE: We are not currently hiring, but we are leaving this page up for the future.",
    "WE ARE NOT CURRENTLY HIRING ADDITIONAL NPs . IF YOU ARE INTERESTED IN JOINING, APPLY BELOW.",
    "We are not currently hiring for this position.",
    "Hiring for this role is currently paused.",
    "This position is not for immediate vacancy but is intended to fill future openings.",
    "This posting is not for a current vacancy.",
    "This is not a live job opening.",
    "While this is not an immediate opening, we welcome applications.",
    "We’re not actively hiring for this role at the moment, but we welcome applications.",
    "We are not currently hiring for this position, but we invite you to join our talent pool.",
    "We are not currently hiring in Alaska.",
  ];
  expect(
    prepare(
      descriptions.map((description) => posted({ description })),
      0
    )
  ).toHaveLength(1);
});

it("uses the required work site inside a broad remote region", () => {
  const [job] = prepare(
    [
      posted({
        locations: [unaddressed("Remote-US")],
        description:
          "Work Location: Onsite at Scott AFB, IL (This is not a remote position)",
      }),
    ],
    0
  );
  expect(
    normalized({
      title: "Engineer - Hybrid - Fort Meade",
      locations: [unaddressed("Remote-US")],
      description: "Work Location: Onsite at Fort Meade, MD",
    })?.workplace
  ).toBe("hybrid");
  expect(job?.seat).toStrictEqual([unaddressed("Scott AFB, IL")]);
  expect(job?.workplace).toBe("onsite");
});

it.each([
  ["This is an on-site position in Grand Rapids, MI****", "Grand Rapids, MI"],
  [
    "This position is not remote, it is onsite located in Maplewood, NJ & Jersey City, NJ**",
    "Maplewood, NJ & Jersey City, NJ",
  ],
  [
    "This is an onsite position in Hazelwood, Missouri****",
    "Hazelwood, Missouri",
  ],
])(
  "places a region-wide posting at its required site in %s",
  (description, city) => {
    const [job] = prepare(
      [posted({ description, locations: [unaddressed("East US Region")] })],
      0
    );
    expect(job).toMatchObject({
      workplace: "onsite",
      seat: [unaddressed(city)],
    });
  }
);

it.each([
  ["Engineer (Hybrid)", "This role is hybrid in Raleigh."],
  ["Engineer Hybrid", "This is a Hybrid role based out of our office."],
  [
    "Engineer (Hybrid)",
    "This role offers a hybrid work model (2 days a week in office).",
  ],
])("honours a hybrid title corroborated by %s %s", (title, description) => {
  expect(
    normalized({ title, description, workplace: "remote" })?.workplace
  ).toBe("hybrid");
});

it("keeps a list of office options out of the required seat", () => {
  const [job] = prepare(
    [
      posted({
        description:
          "This is an onsite position in our NYC or SF office, five days per week.",
      }),
    ],
    0
  );
  expect(job?.seat).toEqual([]);
});
