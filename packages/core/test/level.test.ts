import { describe, expect, it } from "@effect/vitest";
import { Schema, Struct } from "effect";

import { LEVELS } from "../src/domain.ts";
import { classifyLevels } from "../src/level.ts";
import { between, oneTo } from "./support.ts";

const RANKS = {
  associate: "junior",
  i: "junior",
  ii: "mid",
  iii: "senior",
  junior: "junior",
  lead: "senior",
  mid: "mid",
  principal: "staff",
  senior: "senior",
  "sr.": "senior",
  staff: "staff",
} as const;
const Rank = Schema.Literals(Struct.keys(RANKS));

const classifyLevel = (title: string, description = "") =>
  classifyLevels([{ description, title }])[0];

const TEAMS = {
  "": undefined,
  " (Junior)": "junior",
  " (Senior)": "senior",
  " - Berlin": undefined,
  ", Payments": undefined,
} as const;
const Posted = Schema.Struct({
  role: Schema.Literals(["Designer", "Engineer"]),
  team: Schema.Literals(Struct.keys(TEAMS)),
  years: Schema.NullOr(between(0, 9)),
});

const askedFor = (years: number) => {
  if (years <= 1) {
    return "junior";
  }
  return years >= 5 ? "senior" : "mid";
};

const leadsATeam = "Manage a team of five engineers.";

describe("classifyLevels", () => {
  it.each([
    ["Executive Assistant to the CEO", "mid"],
    ["CEO Office Associate", "junior"],
    ["Chief of Staff, CFO", "senior"],
    ["Staff Engineer [Office of the CTO]", "staff"],
    ["Chief Financial Officer", "executive"],
    ["Public Affairs, Head of Germany", "executive"],
  ])(
    "reads an executive in %s only as the role itself → %s",
    (title, level) => {
      expect(classifyLevel(title)).toBe(level);
    }
  );

  it.each([
    ["Chief of Staff", "senior"],
    ["Vice President, Chief of Staff to the CEO", "executive"],
    ["Member of Technical Staff", "mid"],
    ["Member of Product Staff, Growth", "mid"],
    ["Staff Psychiatrist (MD or DO)", "mid"],
    ["Chief Engineer, Maritime", "staff"],
    ["Field CTO, EMEA", "staff"],
    ["RVP, Enterprise Sales", "executive"],
    ["VP of Marketing", "executive"],
    ["Director of Sales", "executive"],
    ["Software Engineer, Emerging Talent", "junior"],
    ["Sales Development Representative, DACH", "junior"],
    ["Enterprise BDR", "junior"],
    ["Senior Business Development Representative", "senior"],
    ["Account Development Representative II", "mid"],
    ["Field Enablement Manager - BDR & SMB", "mid"],
    ["Directrice/Directeur Adjoint(e) de Magasin", "manager"],
    ["Business Development Manager", "mid"],
    ["Emerging Talent & Onboarding Program Manager", "mid"],
    ["Directeur de comptes principal(e) / Senior Account Executive", "senior"],
    ["Analyste principal(e) en information financière", "staff"],
    ["Senior Robotics Engineer / Ingénieur principal(e)", "senior"],
    ["Senior Member of Technical Staff", "senior"],
    ["Staff Accountant", "mid"],
    ["General Counsel", "mid"],
    ["Associate General Counsel", "senior"],
    ["Associate Counsel, Corporate", "mid"],
    ["Strategic Account Director, Financial Services", "senior"],
    ["Research Fellow", "junior"],
    ["Technical Fellow, Propulsion", "staff"],
    ["Shift Lead", "mid"],
    ["Crew Chief", "mid"],
    ["Substitute - Support Staff", "mid"],
    ["Senior Research Staff, Adversarial Intelligence", "senior"],
    ["Associate Director, Regulatory Affairs", "manager"],
    ["AI Resident", "junior"],
    ["Forward Deployment Engineer (Residency Program)", "junior"],
    ["Resident Engineer - Finland", "mid"],
    ["Resident Manufacturing Test Engineer", "mid"],
    ["Resident Chef (Sur La Table)", "mid"],
    ["University Recruiter", "mid"],
    ["Recruiting Intern", "intern"],
    ["Werkstudent Legal (m/f/d)", "intern"],
    ["Stage - Strategy & Operations (x/f/m)", "intern"],
    ["Software Engineer I", "junior"],
    ["Senior Software Engineer I", "senior"],
  ])("reads %s for what the phrase means → %s", (title, level) => {
    expect(classifyLevel(title)).toBe(level);
  });

  it.prop(
    "gives a title naming a range of levels the lower of the two, whatever joins them",
    {
      from: Rank,
      joint: Schema.Literals([
        "/",
        " / ",
        "-",
        " – ",
        " or ",
        " to ",
        " & ",
        " + ",
      ]),
      to: Rank,
    },
    ({ from, joint, to }) => {
      const [lower] = [RANKS[from], RANKS[to]].toSorted(
        (one, other) => LEVELS.indexOf(one) - LEVELS.indexOf(other)
      );
      expect(classifyLevel(`Welding Engineer (${from}${joint}${to})`)).toBe(
        lower
      );
    }
  );

  it.each([
    ["Staff / Sr. Staff Security Engineer", "staff"],
    ["Senior Staff Engineer", "staff"],
    ["Staff+ Software Engineer", "staff"],
    ["Senior Scientist I/II", "senior"],
    ["Sales Lead - Mid-Market", "senior"],
    ["Research Scientist II/Senior Research Scientist", "mid"],
    ["Technician 3, Manufacturing", "senior"],
    ["Software Engineer 2", "mid"],
    ["SDE-1, Partner Engineering", "junior"],
    ["Security Engineer III - SOC", "senior"],
    ["Enterprise Account Executive UK&I", "mid"],
    ["Solutions Architect x 2 New Roles", "mid"],
    ["Support Specialist, Tier 1", "mid"],
  ])("reads the grade in %s → %s", (title, level) => {
    expect(classifyLevel(title)).toBe(level);
  });

  it("uses an explicit invitation to new graduates only without a grade or minimum experience", () => {
    expect(classifyLevel("Dietitian", "New grads welcome!")).toBe("junior");
    expect(
      classifyLevel(
        "Dietitian",
        "New grads welcome to apply for other openings. 5 years of experience required."
      )
    ).toBe("senior");
    expect(classifyLevel("Dietitian", "No new grads welcome.")).toBe("mid");
  });
  it("counts a manager as one only when the title or the description says they lead people", () => {
    expect(
      classifyLevel(
        "Sr. Clinical Operations Manager",
        "People Management: Oversee daily operations."
      )
    ).toBe("manager");
    expect(classifyLevel("Product Marketing Manager")).toBe("mid");
    expect(classifyLevel("Product Marketing Manager", leadsATeam)).toBe(
      "manager"
    );
    expect(classifyLevel("Manager, Customer Success")).toBe("manager");
    expect(classifyLevel("Technical Program Manager, Engineering")).toBe("mid");
    for (const title of [
      "Engineering Manager",
      "Store Manager",
      "Production Supervisor (2nd Shift)",
      "Foreman, Welding",
      "SDR Manager - APJ",
      "Tech Lead Manager, Disputes",
      "Group Product Manager",
      "Product Design Manager",
    ]) {
      expect(classifyLevel(title)).toBe("manager");
    }
    expect(classifyLevel("Account Director")).toBe("senior");
    expect(classifyLevel("Software Engineer", leadsATeam)).toBe("mid");
  });

  it.each([
    ["Operations Manager", "Lead and train a dedicated facility team."],
    [
      "Clinical Pharmacy Manager",
      "You will supervise and support pharmacists.",
    ],
    ["Strategy Lead", "You'll lead a team of policy strategists."],
    ["Regional Lead", "Build and lead a skilled team."],
    [
      "Software Development Manager",
      "Responsible for leading, developing, and scaling our software development teams.",
    ],
  ])("recognizes staff supervision by a %s", (title, description) => {
    expect(classifyLevel(title, description)).toBe("manager");
  });

  it("counts a sales director as an executive only when the description gives them sellers to lead", () => {
    const title = "Regional Sales Director, Enterprise";
    expect(classifyLevel(title, "Exceed your own annual quota.")).toBe(
      "senior"
    );
    expect(
      classifyLevel(title, "Hire and coach a team of Account Executives.")
    ).toBe("executive");
    expect(classifyLevel("Director of Sales", "Exceed quota.")).toBe(
      "executive"
    );
  });

  it("counts the general manager of a shop as a manager, and of a business as an executive", () => {
    const title = "General Manager, London";
    const shop = "Run the café. Greet guests.\nKeep the shop clean.";
    expect(classifyLevel(title, shop)).toBe("manager");
    expect(classifyLevel(title, "Own the P&L of our app store.")).toBe(
      "executive"
    );
    expect(classifyLevel("Director of Retail", shop)).toBe("executive");
  });

  it("takes no word for leading people from a description that says the role has no reports", () => {
    expect(
      classifyLevel(
        "Senior Product Manager",
        `${leadsATeam} This is an Individual Contributor role.`
      )
    ).toBe("senior");
    expect(
      classifyLevel(
        "Program Manager",
        "Experience with direct reports is a plus, though the role has no direct reports."
      )
    ).toBe("mid");
    expect(
      classifyLevel(
        "Program Manager",
        `${leadsATeam} The role does not include people management.`
      )
    ).toBe("mid");
  });

  it.each([
    [
      "Flight Test Engineer",
      "This is an entry-level role intended for an engineer.",
      "junior",
    ],
    [
      "Assembly Technician",
      "This position is an entry level role. 2 years of experience preferred.",
      "junior",
    ],
    [
      "Global Quality Assurance Executive Leader",
      "You will lead a team of directors across sites.",
      "executive",
    ],
  ])("uses the stated scope of a %s", (title, description, level) => {
    expect(classifyLevel(title, description)).toBe(level);
  });

  it.prop(
    "places a title with no level word by the first years of experience its description asks for",
    { asked: oneTo(4, between(0, 30)) },
    ({ asked }) => {
      const description = asked
        .map((years) => `${years}+ years of relevant experience.`)
        .join("\n");
      const first = asked.find((years) => years < 20);
      let expected = "mid";
      if (first !== undefined && first <= 1) {
        expected = "junior";
      } else if (first !== undefined && first >= 5) {
        expected = "senior";
      }
      expect(classifyLevel("Software Engineer", description)).toBe(expected);
    },
    { arbitrary: { runs: 300 } }
  );

  it.each([
    ["5+ years in backend engineering", "senior"],
    ["3-5 years in IT support", "mid"],
    ["0 to 2 years selling software", "junior"],
    ["At least five years of post-qualification experience", "senior"],
    ["Minimum of 1 year in a customer-facing role", "junior"],
    ["Six or more years building data pipelines", "senior"],
    ["7 years of hands-on product design experience", "senior"],
    ["Five (5) years of experience in clinical operations", "senior"],
    ["4 years + experience in a software engineering role", "mid"],
    ["Ship for 7\nyears of experience", "mid"],
    ["Shipped 7 years\nExperience matters", "mid"],
    ["Up to 5 years of experience in finance", "mid"],
    ["Our three co-founders have worked together for 12+ years", "mid"],
    ["3 births OR have at least 5 years of experience\n5+ years", "mid"],
    ["You must be 18+ years of age", "mid"],
    ["Must be at least 18 years of age", "mid"],
    ["At least 16 years old with a valid work permit", "mid"],
    ["We doubled revenue in 6 years", "mid"],
    ["A paid sabbatical after 5 years", "mid"],
    ["Accounts for 16-17 year olds", "mid"],
    ["On the Rise: 0–4 Years in Business", "mid"],
    ["10+ years in business development", "senior"],
    ["10+ years of runway", "mid"],
    ["Growth two to five years out\n5+ years out of college", "senior"],
    ["Continuous residency in the UK for at least 5 years", "mid"],
    ["Residency in internal medicine and 5+ years of practice", "senior"],
    ["Having lived or worked in Spain for at least one year", "mid"],
    ["A driving license held for a minimum of 5 years", "mid"],
    ["Checks cover the past 7–10 years", "mid"],
    ["Met quota over the past 5-6 years", "senior"],
    ["We double over the next five to six years.\n1+ years in sales", "junior"],
  ])("reads the years asked in %s → %s", (description, level) => {
    expect(classifyLevel("Software Engineer", description)).toBe(level);
  });

  it.prop(
    "gives a posting that says nothing the level most of its company's same role ask for, the lower on a tie, and mid when none asks",
    { board: oneTo(12, Posted) },
    ({ board }) => {
      const expected = board.map(({ role, team, years }) => {
        const peers = board.flatMap((peer) =>
          peer.role === role && !TEAMS[peer.team] && peer.years !== null
            ? [askedFor(peer.years)]
            : []
        );
        const [most = "mid"] = (["junior", "mid", "senior"] as const)
          .filter((level) => peers.includes(level))
          .toSorted(
            (one, other) =>
              peers.filter((peer) => peer === other).length -
              peers.filter((peer) => peer === one).length
          );
        return TEAMS[team] ?? (years === null ? most : askedFor(years));
      });
      expect(
        classifyLevels(
          board.map(({ role, team, years }) => ({
            description: years === null ? "" : `${years}+ years of experience`,
            title: `${role}${team}`,
          }))
        )
      ).toStrictEqual(expected);
    },
    { arbitrary: { runs: 300, size: 30 } }
  );

  it.prop(
    "lets a level word in the title outrank the years a description asks for",
    { years: between(0, 25) },
    ({ years }) => {
      const description = `${years}+ years of experience`;
      expect(classifyLevel("Senior Software Engineer", description)).toBe(
        "senior"
      );
      expect(classifyLevel("Software Engineer II", description)).toBe("mid");
      expect(classifyLevel("Junior Product Manager", description)).toBe(
        "junior"
      );
    }
  );

  it.prop(
    "meets a lead or an associate in the middle when the years asked are few for the one or many for the other",
    { years: between(0, 19) },
    ({ years }) => {
      const description = `${years}+ years of experience`;
      expect([
        classifyLevel("Partnerships Lead", description),
        classifyLevel("Senior Lead, Partnerships", description),
        classifyLevel("Associate, Partnerships", description),
      ]).toStrictEqual([
        years < 3 ? "mid" : "senior",
        "senior",
        years < 3 ? "junior" : "mid",
      ]);
    }
  );
});

it("uses an explicit individual remit even for management titles", () => {
  const title = "Manager, Business Development";
  expect(
    classifyLevel(
      "Staff Product Manager",
      "This is a senior individual contributor role."
    )
  ).toBe("staff");
  expect(
    classifyLevel(
      "Associate Director, Compliance",
      "This is a senior individual contributor role."
    )
  ).toBe("senior");
  expect(
    classifyLevel("Sales Director", "This is an individual contributor role.")
  ).toBe("senior");
  expect(
    classifyLevel(title, "This is a senior individual contributor role.")
  ).toBe("senior");
  expect(
    classifyLevel(title, "This is an individual contributor position.")
  ).toBe("mid");
  expect(
    classifyLevel(title, "Coach each individual contributor on your team.")
  ).toBe("manager");
});

it.each([
  ["Especialista Sênior", "senior"],
  ["Analista Júnior", "junior"],
  ["AI产品经理实习生", "intern"],
  ["就業型インターンシップ", "intern"],
  ["마케팅 인턴 (1년)", "intern"],
])("reads the explicit level in %s", (title, level) => {
  expect(classifyLevel(title)).toBe(level);
});

it.each([
  "L&D Program Manager - Early Career Onboarding",
  "Specialist I - Technical Revenue Recognition",
])("uses experience when %s names a program or internal grade", (title) => {
  expect(
    classifyLevel(
      title,
      "The candidate must have 6–8 years of relevant experience."
    )
  ).toBe("senior");
});

it.each([
  "5+ years of experience preferred",
  "2.5–4 years of experience",
  "PhD or MS with 6 years of industry experience",
])("leaves grade I alone for %s", (description) => {
  expect(classifyLevel("Scientist I", description)).toBe("junior");
});
