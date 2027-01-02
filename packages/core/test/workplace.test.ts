import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  classifyWorkplace,
  describedWorkplace,
  namedWorkplace,
  settledWorkplace,
} from "../src/workplace.ts";

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
] as const;

describe("describedWorkplace", () => {
  it.each([
    [
      "This role requires on-site work hours and is not eligible for remote and/or hybrid work.",
      "onsite",
    ],
    [
      "Ability to work hybrid (3 days per week) out of our headquarters office.",
      "hybrid",
    ],
    [
      "At first you will be fully in person. After passing probation, the role is hybrid.",
      "hybrid",
    ],
    ["This role is based in Lehi, Utah, with hybrid flexibility.", "hybrid"],
    ["Palo Alto, California, or remote within the US.", "remote"],
  ])("recognizes the offered work arrangement in %s", (text, expected) => {
    expect(describedWorkplace(text)).toBe(expected);
  });

  it("reads days in the office, or a hybrid policy, as hybrid", () => {
    expect(
      [
        "We operate on a hybrid model with a minimum of two days per week at office locations.",
        "This is a hybrid remote position.",
        "Location-based hybrid policy: we expect staff in an office at least 25% of the time.",
        "In-person attendance is expected at least 3 days per week.",
        "This role is hybrid out of our Austin office.",
        "Redwood City, CA (Hybrid)",
        "While we are remote-first, this role asks for three days a week in our office.",
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 7 }, () => "hybrid"));
  });

  it("reads a role open to anywhere in a country as remote", () => {
    expect(
      [
        "Location: Remote | Travel: 10%",
        "We are a remote-first company.",
        "Our team is fully distributed.",
        "This role can be held from one of our US hubs or remotely in the United States.",
        "A remote opportunity for nurses.",
        "This opportunity is remote.",
        "The position can be performed remotely.",
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 7 }, () => "remote"));
  });

  it("finds the line that says so wherever it stands in the description", () => {
    for (const [said, workplace] of [
      ["Hybrid with meaningful time at the office in Stockholm.", "hybrid"],
      [
        "Based in Stockholm. Hybrid with meaningful time at the office.",
        "hybrid",
      ],
      ["Location:\nRemote", "remote"],
      ["Work two days from home.", "hybrid"],
      ["Spend three days at our hub.", "hybrid"],
      ["Spend five days at our HQ.", "onsite"],
      ["Spend 3 days at our headquarters.", "hybrid"],
    ] as const) {
      expect(describedWorkplace(`About us\n${said}\nBenefits`)).toBe(workplace);
    }
  });

  it("says nothing of a perk, a denial or another sense of the words", () => {
    expect(
      [
        "Up to four weeks per year of fully remote work!",
        "Hybrid or remote work will not be considered.",
        "This position requires a hybrid mastery of Linux and hardware.",
        "Support people working remotely.",
        "This is not a remote or hybrid position and will require relocation.",
        "This role is not eligible for remote/hybrid work.",
        "This role is not eligible for remote and/or hybrid work.",
        "If this role is remote, the range covers every location.",
        "Or, if the role can be performed remote, the range for your location.",
        "Home Office Stipend: an allowance for fully remote and hybrid employees",
        "Before applying to a remote role, check the states listed above.",
        "Certain roles are located fully on-site.",
        "Everyone contributes, whether they are in a hybrid model or fully remote.",
        "We are not considering fully remote candidates.",
        "We do not offer fully remote roles.",
        "There is no remote role here.",
        "This is a non-remote role.",
        "The team is never fully remote.",
        "A remote role isn't possible.",
        "Fully remote is not possible.",
      ]
        .map(describedWorkplace)
        .filter((value) => value !== null)
    ).toEqual([]);
  });

  it("reads what a job is past what it is not, or what other jobs are", () => {
    expect(
      [
        "This is not a remote role, but a hybrid role.",
        "If this role is remote, the range is wider. Work from the office 3+ days a week.",
        "Go into the office 3 days per week. Specific positions may require onsite attendance 5 days per week.",
        "Three days on-site is the rule. Certain lab positions are located fully on-site.",
        "This remote role is open to some of our employees; it is fully remote.",
        "Work beside some of the best teams in a hybrid role.",
      ].map(describedWorkplace)
    ).toStrictEqual([
      "hybrid",
      "hybrid",
      "hybrid",
      "hybrid",
      "remote",
      "hybrid",
    ]);
  });

  it("reads a count of office days however it is written, and in German or French", () => {
    expect(
      [
        "You will be in the office 3x a week.",
        "Three to five days/week in our London office",
        "We ask for 4 days onsite.",
        "3 days per week at our San Francisco office",
        "#LI_Hybrid",
        "New York City · Hybrid · Full-time",
        "Hybrid in Clarksburg, MD",
        "This is a hybrid, full-time position based in San Francisco.",
        "Hybrides Arbeiten: 3 Tage Office, 2 Tage Homeoffice",
        "Ce poste suit un calendrier hybride.",
        "You will be in our Pune office for 3 days in a week.",
        "Based in our SoHo office at least three days (Tue–Thu) per week",
        "Austin, TX (Hybrid/Flexible)",
        "Paris, 1 to 2 days WFH",
        "On average one day of remote work per week",
        "This is a hybrid job in Austin.",
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 16 }, () => "hybrid"));
  });

  it.prop(
    "reads two to four weekdays in the office as hybrid, however they are listed, and all five as no hybrid week",
    {
      days: Schema.Array(Schema.Literals(WEEKDAYS)).check(
        Schema.isMinLength(2),
        Schema.isUnique()
      ),
      joined: Schema.Literals([", ", "/", " & ", " and ", ", and "]),
      letters: Schema.Literals([3, 9]),
      sentence: Schema.Literals([
        "We are in the office on _.",
        "In person _ in Boston",
        "We work _ in our SoHo office.",
        "Schedule: _ onsite",
      ]),
    },
    ({ days, joined, letters, sentence }) => {
      const listed = days.map((day) => day.slice(0, letters)).join(joined);
      expect(describedWorkplace(sentence.replace("_", listed))).toBe(
        days.length < WEEKDAYS.length ? "hybrid" : null
      );
    }
  );

  it("reads a span of weekdays in the office as hybrid unless it is the whole week, a shift or lunch", () => {
    expect(
      [
        "Based in our London office Monday to Thursday",
        "In office: Tue\u2013Thurs",
        "We spend at least half of our time each quarter in the office.",
        "On-site hours: Monday through Friday",
        "On site Monday - Thursday, 6:00am to 4:30pm",
        "On-site Wednesday, Thursday, Friday, Saturday",
        "Dinner in the office Monday - Thursday",
      ].map(describedWorkplace)
    ).toStrictEqual(["hybrid", "hybrid", "hybrid", null, null, null, null]);
  });

  it("reads five days or more in the office as on-site", () => {
    expect(
      [
        "Commitment: 5 days in-person",
        "This role is 5 days in office in SF.",
        "We work in person in San Francisco, 6 days a week.",
        "On-site 5 days, full time, permanent.",
        "In person at our Rincon Hill office, typically 5–6 days a week.",
        "An on-site role with a small team.",
        "Schedule: five days per week.",
        "Schedule: 5 days/week",
        "This role is in-person.",
        "The team is fully onsite.",
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 10 }, () => "onsite"));
  });

  it("reads no workplace from lunches, trials, interviews, products, a monthly visit or a mix of duties", () => {
    expect(
      [
        "Catered on-site lunches (3x per week)",
        "Enjoy your lunch 3 times/week at the office",
        "Round 4: onsite paid work trial for three days",
        "We decide 2-3 days after the on-site interview.",
        "Skills: hybrid/multi-cloud networking",
        "Hybrid-electric propulsion",
        "In-office catering 3x per week",
        "Technical screen, then a one-day onsite in San Francisco",
        "Work from our Manhattan office 6 days a month.",
        "2 days in the office per month",
        "Then a paid three-day remote work trial in our codebase.",
        "This is a hybrid role that blends sales and engineering.",
        "This is a hybrid role split equally between sales and support.",
        "This is a hybrid role: part engineer, part problem solver.",
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 14 }, () => null));
  });
});

describe("settledWorkplace", () => {
  it("reads an on-site job as hybrid when its description asks for fewer than five days", () => {
    expect(
      [
        "Working in the office, at least three days a week, is essential.",
        "Location-based hybrid policy: we expect staff in an office at least 25% of the time.",
        "This position requires a hybrid work schedule.",
        "This is a hybrid role based in our New York City office.",
        "Our team follows a hybrid model.",
      ].map((description) => settledWorkplace("onsite", description))
    ).toStrictEqual(Array.from({ length: 5 }, () => "hybrid"));
  });

  it("reads an on-site job as remote when its description says so of this very job", () => {
    expect(
      [
        "This is a remote position, open to candidates in Atlanta.",
        "This role is remote-first, from anywhere in Germany.",
        "This is a fully remote role based in LATAM",
        "Perks and snacks. #LI-Remote",
        "This is a remote, seller-facing role.",
        "This is a remote, fulltime, field role.",
      ].map((description) => settledWorkplace("onsite", description))
    ).toStrictEqual(Array.from({ length: 6 }, () => "remote"));
  });

  it("leaves an on-site job alone when its description is vague or agrees", () => {
    expect(
      [
        "We de-risk vulnerabilities across your hybrid environment.",
        "Perks: hybrid work options and flexibility",
        "This may not suit you if you need a remote or hybrid schedule.",
        "Hybrid model of care, five days a week in our clinic",
        "Patients are seen in a hybrid model of care.",
        "We are a remote-first company.",
        "Remote roles: staff must be based in the US.",
        "This role is remote optional outside of the Bay Area.",
        "",
      ].map((description) => settledWorkplace("onsite", description))
    ).toStrictEqual(Array.from({ length: 9 }, () => "onsite"));
  });

  it("keeps any other stated workplace, and reads the description without one", () => {
    const hybrid = "This is a hybrid role.";
    expect(settledWorkplace("remote", hybrid)).toBe("remote");
    expect(settledWorkplace("hybrid", "This role is fully onsite.")).toBe(
      "hybrid"
    );
    expect(settledWorkplace(null, hybrid)).toBe("hybrid");
    expect(settledWorkplace(null, "Hybrid team, great snacks")).toBe("hybrid");
    expect(settledWorkplace(null, "Great snacks")).toBeNull();
  });
});

describe("classifyWorkplace", () => {
  it("reads a home as remote where a location or a title names it", () => {
    expect(
      [
        "Home Office - US",
        "IND.BLR.Home Office",
        "Work from Home, Texas",
        "Works from home",
        "Office of Homeland Security",
        "Homewood, AL",
      ].map(classifyWorkplace)
    ).toStrictEqual(["remote", "remote", "remote", "remote", null, null]);
  });
});

describe("namedWorkplace", () => {
  it("takes the places' word over the title's, unless the title notes a hybrid job or splits its week", () => {
    expect(
      [
        ["Manager, Remote Rider Assistance", "Ann Arbor, MI - Onsite"],
        ["Product Director (Hybrid Casual)", "Remote Europe"],
        ["Analyst I (Hybrid, Austin)", "USA - Remote"],
        ["Account Executive - Hybrid", "Remote (United States)"],
        ["Family Physician - 4 days in clinic, 1 day remote", "Boston, MA"],
        ["Support (Télétravail complet possible - Brest)", "Brest"],
        ["Engineer, Distributed Caching", "Seattle"],
        ["Zero Day Engineer", "Austin, TX"],
      ].map(([title = "", places = ""]) => namedWorkplace(title, places))
    ).toStrictEqual([
      "onsite",
      "remote",
      "hybrid",
      "hybrid",
      "hybrid",
      "remote",
      null,
      null,
    ]);
  });
});

it("resolves conflicts between location tags and explicit attendance", () => {
  expect(
    settledWorkplace(
      "remote",
      "Work Location: Onsite at the base (This is not a remote position)"
    )
  ).toBe("onsite");
  const schedule =
    "#LI-Onsite Our in-office work policy is designed to keep you connected - with four days a week in the office and Fridays from home for those near one of our offices.";
  expect(settledWorkplace(null, schedule)).toBe("hybrid");
  expect(
    settledWorkplace(null, schedule.replace("#LI-Onsite", "#LI-Remote"))
  ).toBe("remote");
  expect(settledWorkplace("remote", schedule)).toBe("remote");
});

it("uses the role’s explicit arrangement over office perks and location labels", () => {
  expect(
    settledWorkplace("remote", "This is a fully on-site, in office role.")
  ).toBe("onsite");
  expect(
    settledWorkplace(
      null,
      "Work Model: Remote Field Role\nThree days a week in our offices."
    )
  ).toBe("remote");
  expect(settledWorkplace(null, "Work Model: Hybrid Field Role")).toBe(
    "hybrid"
  );
  expect(namedWorkplace("Analista | Híbrido/SP", "São Paulo")).toBe("hybrid");
  expect(namedWorkplace("Analista", "Remoto")).toBe("remote");
});
