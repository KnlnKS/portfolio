import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  classifyFunction,
  classifyWorkplace,
  describedWorkplace,
  namedWorkplace,
  settledWorkplace,
} from "../src/classify.ts";

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
] as const;

describe("classifyFunction", () => {
  it.each([
    ["Senior Software Engineer, Payments", "engineering"],
    ["Solutions Engineer", "sales"],
    ["Product Manager, Growth", "product"],
    ["Senior Product Manager", "product"],
    ["Engineering Manager", "engineering"],
    ["VP of Marketing", "marketing"],
    ["Data Scientist Intern", "data"],
    ["Research Scientist", "research"],
    ["Staff Product Designer", "design"],
    ["Customer Success Manager", "customer"],
    ["General Counsel", "legal"],
    ["Senior Design Verification Engineer", "engineering"],
    ["Growth Engineer", "engineering"],
    ["Content Engineer", "marketing"],
    ["Technical Content Engineer", "marketing"],
    ["Senior RF Communications Engineer, Space", "engineering"],
    ["Product Compliance Engineer", "engineering"],
    ["Security Operations Analyst", "engineering"],
    ["Chief Information Security Officer", "engineering"],
    ["Physical Security Specialist", "operations"],
    ["Senior Industrial Security Analyst", "operations"],
    ["Hardware Design Engineer", "engineering"],
    ["Security Officer I (Armed)", "operations"],
    ["Psychiatric Nurse Practitioner (PMHNP)", "clinical"],
    ["Board Certified Behavior Analyst (BCBA)", "clinical"],
    ["Urgent Care Medical Assistant", "clinical"],
    ["Senior Clinical Data Engineer", "data"],
    ["Forward Deployed Software Engineer", "sales"],
    ["Staff Software Engineer -Tax Setup", "engineering"],
    ["SoC Micro-Architect & RTL Designer", "engineering"],
    ["Director of Product Security", "engineering"],
    ["Senior Director, Product, Ads", "product"],
    ["Commercial Contracts Lawyer", "legal"],
    ["IT Support Specialist", "it"],
    ["Retail Sales Associate (Seattle Premium Outlets)", "retail"],
    ["Senior CNC Machinist - B Shift", "trades"],
    ["Staff SDET", "engineering"],
    ["Clinical QA Nurse (RN)", "clinical"],
    ["Community Health Worker - Long Beach", "clinical"],
    ["Associate Director, Drug Safety", "clinical"],
    ["Head of AI (All Genders)", "engineering"],
    ["AI Platform Team Lead", "engineering"],
    ["Applied AI - Forward Deployed Engineer - Defense", "sales"],
    ["Product Marketer, AI Products", "marketing"],
    ["AI Silicon, Analog Mask Designer", "engineering"],
    ["PCB Layout Designer III", "engineering"],
    ["CPU Custom Memory Design - SRAMs", "engineering"],
    ["Staff, Design For Test", "engineering"],
    ["Senior Piping Designer", "engineering"],
    ["Junior Interior Designer", "design"],
    ["Associate Instructional Designer", "people"],
    ["Learning Architect & Designer", "people"],
    ["Medicinal Chemistry Design Lead", "research"],
    ["Regulatory Engineer", "engineering"],
    ["Compliance Test Engineer", "engineering"],
    ["Legal Entity Controller", "finance"],
    ["Legal Engineer, Mid-Market", "sales"],
    ["Certified Occupational Therapy Assistant", "clinical"],
    ["Executive Assistant", "operations"],
    ["Seasonal Kitchen Assistant", "retail"],
    ["Director, Product Quality", "operations"],
    ["VP of Product Engineering", "engineering"],
    ["Executive Business Partner", "operations"],
    ["Business Analyst, Payments", "operations"],
    ["Statistical Analyst", "data"],
    ["Analyst Relations Manager", "marketing"],
    ["Senior Brand Designer", "design"],
    ["Senior Design Reliability Engineer", "engineering"],
    ["Head of People", "people"],
    ["People Business Partner", "people"],
    ["Accounts Payable Analyst", "finance"],
    ["AI Deployment Strategist", "customer"],
    ["Enterprise Renewals Manager", "sales"],
    ["Virtual Speech-Language Pathologist (SLP)", "clinical"],
    ["Sous Chef", "retail"],
    ["Lead VFX Artist", "design"],
    ["Computational Biologist", "research"],
    ["Strategic Sourcing Manager", "operations"],
    ["Vehicle Safety - Occupant Protection Engineer", "engineering"],
    ["Tech Lead - Trading Squad", "engineering"],
    ["Talent Community Manager", "people"],
    ["Director, Talent Network", "people"],
    ["Software Engineer, Data Pipelines", "engineering"],
    ["Business Developer - Orléans (x/f/m)", "sales"],
    ["Per Diem Clinical Research Nurse - Home Visits", "clinical"],
    ["R&D Engineering Technician", "trades"],
    ["EMEA Tax Compliance Lead", "finance"],
    ["Sr. Analyst, Tax & Compliance - Backfiling", "finance"],
    ["Senior Growth Product Manager", "product"],
    ["Senior IT Product Manager, Accounting", "product"],
    ["Forward Deployed Product Manager", "sales"],
    ["Sales Account Manager: Financial Services", "sales"],
    ["Director, Financial Planning", "finance"],
    ["People Onboarding Specialist", "people"],
    ["Technical New Hire Onboarding Facilitator", "people"],
    ["Senior Client Onboarding Specialist", "customer"],
    ["Site Reliability Internship - Summer 2027", "engineering"],
    ["Java Team Lead", "engineering"],
    ["Fullstack Senior", "engineering"],
    ["Regional Acct Manager", "sales"],
    ["Regional Account Mgr", "sales"],
    ["Nutrition Services Aide", "clinical"],
    ["Endodontist", "clinical"],
    ["Fund Services. Intern", "finance"],
    ["Senior Officer, Depositary", "finance"],
    ["Assistant Manager - Corporate Secretarial", "legal"],
    ["In-House Tailor", "retail"],
    ["エンタープライズセールス", "sales"],
    ["プロダクトマネージャー(BtoB)", "product"],
    ["社内SE（インフラ）", "it"],
    ["Consultora de Experiência do Cliente", "customer"],
    ["Senior Strategist, Career Development", "people"],
    ["Chargée ou chargé de projet, Géotechnique", "engineering"],
    ["Surveillante ou Surveillant de Chantier", "trades"],
    ["Senior Director, Project Controls", "operations"],
  ])("%s → %s", (title, fn) => {
    expect(classifyFunction(title)).toBe(fn);
  });

  it.each([
    ["Release Manager", "Release & Compliance", "engineering"],
    ["Senior Proposal Specialist", "Government Affairs", "sales"],
    ["Manager, Proposals and Capture", "Legal and Business Affairs", "sales"],
    ["Director, Deals Desk", "Finance", "sales"],
    [
      "Support Lead / Chef(fe) d’équipe Support",
      "Customer Success",
      "customer",
    ],
    ["Chef de produit principal", "Sales", "sales"],
    ["Executive Chef", "Operations", "retail"],
  ])("reads %s over its department, %s → %s", (title, department, fn) => {
    expect(classifyFunction(title, department)).toBe(fn);
  });

  it.each([
    ["Program Manager", "Human Resources", "people", "operations"],
    ["Technical Program Manager", "Product", "product", "engineering"],
    ["Growth Lead, Navy", "Business Development", "sales", "marketing"],
    ["Product Specialist", "Customer Support", "customer", "product"],
    ["Assistant Manager", "Controllership & Tax", "finance", "operations"],
    ["Talent Lead", "Operations", "operations", "people"],
    ["Shift Lead", "Retail Stores", "retail", "operations"],
    ["Data Lead", "Clinical Operations", "clinical", "data"],
  ])(
    "lets a department outrank the bare word in %s: %s → %s, else %s",
    (title, department, fn, alone) => {
      expect(classifyFunction(title, department)).toBe(fn);
      expect(classifyFunction(title)).toBe(alone);
    }
  );

  it("lets what a title names outrank a department that is only a bare word", () => {
    expect(classifyFunction("Head of Patents", "Growth & Engagement")).toBe(
      "legal"
    );
    expect(classifyFunction("Wizard", "Growth & Engagement")).toBe("marketing");
  });

  it("counts design in a department only when it does not stand behind another team", () => {
    expect(classifyFunction("Wizard", "Design & Research")).toBe("design");
    expect(classifyFunction("Wizard", "Product Design")).toBe("design");
    expect(classifyFunction("Wizard", "Engineering, Product, and Design")).toBe(
      "engineering"
    );
    expect(classifyFunction("Wizard", "Product & Design")).toBe("product");
  });

  it("falls back to the department", () => {
    expect(classifyFunction("Wizard", "Engineering")).toBe("engineering");
    expect(classifyFunction("Wizard", "Client Advocacy")).toBe("customer");
    expect(classifyFunction("Wizard", "Cost of Revenue")).toBeNull();
    expect(classifyFunction("Program Manager", "Data Center - G&A")).toBe(
      "operations"
    );
    expect(classifyFunction("Wizard")).toBeNull();
  });

  it.each([
    ["Field Activation Specialist, HIV Prevention - Boston", "sales"],
    ["Mortgage Loan Officer", "sales"],
    ["Director, Solutions Consulting", "sales"],
    ["Neuropsychologist - Contract (1099)", "clinical"],
    ["Distriktssköterska till Kry Vårdcentral", "clinical"],
    ["PRN APP Charlotte Network", "clinical"],
    ["Crisis Helpline Responder (Laos)", "clinical"],
    ["Incident Response Senior Consultant", "engineering"],
    ["Senior Red Team Operator", "engineering"],
    ["Machine Operator", "operations"],
    ["Flight Test Pilot / EW", "operations"],
    ["Electrical Foreperson", "trades"],
    ["Lead Solar Installer", "trades"],
    ["Mechatroniker für Kälte- und Klimatechnik", "trades"],
    ["Personal Jeweler - Blue Nile", "retail"],
    ["Commercial Contracts Associate", "legal"],
    ["Money Laundering Reporting Officer", "legal"],
    ["Senior Employee Relations Partner", "people"],
    ["Learning & Development Manager", "people"],
    ["Director of Corporate Development", "finance"],
    ["Manager, Payments & Reconciliation", "finance"],
    ["連結経理（リーダー候補）", "finance"],
    ["Computational Biology and Medicine Intern", "research"],
    ["Associate Director, Precision Medicine", "clinical"],
    ["CAD Drafter II", "engineering"],
    ["Avionics Production Lead", "engineering"],
    ["Senior PostgreSQL DBA", "engineering"],
    ["Ingénieur d'essais en vol H/F", "engineering"],
    ["Salesforce Administrator", "it"],
    ["Senior Animation OS Lead", "design"],
    ["Associate Director, Statistical Programming", "data"],
    ["Solar Appointment Setter", "sales"],
    ["Regional Vice President, Central", "sales"],
    ["Manager, AI Outcomes Leads (Tech, Media & Telecom)", "sales"],
    ["Consultor de Vendas - Jundiaí Shopping", "sales"],
    ["VP, Demand Generation", "marketing"],
    ["Principal Technical Customer Manager", "customer"],
    ["Director, Customer Value Architects", "customer"],
    ["Technicien Support Logiciel et Systèmes", "customer"],
    ["Técnico de Producto", "trades"],
    ["Especialista de Producto", "product"],
    ["Power Systems Distribution Specialist", "engineering"],
    ["Production Supervisor - 2nd Shift", "operations"],
    ["Strategic Projects Lead", "operations"],
    ["Front Desk Associate", "operations"],
    ["Production Manager, Avionics", "operations"],
    ["Pediatrician (Contractor)", "clinical"],
    ["Médico/a Urgencias - Barcelona", "clinical"],
    ["Médecin du travail", "clinical"],
    ["Agente Stone - Executivo(a) de Contas Externo", "sales"],
    ["Ejecutivo de Cuentas Corporativas", "sales"],
    ["Accounts Executive", "sales"],
    ["Insurance Advisor", "sales"],
    ["Field Access Manager, Miami", "sales"],
    ["Networking Presales Consultant", "sales"],
    ["Networking Intern", "engineering"],
    ["Flight Sciences Lead - Fixed Wing", "engineering"],
    ["Manager, Sustaining System Test", "engineering"],
    ["Senior Associate, Corporate Governance", "legal"],
    ["Vice President, Corporate Treasurer", "finance"],
    ["Financial Services Representative", "finance"],
    ["2028 Summer Assurance Intern", "finance"],
    ["Valuation Lead", "finance"],
    ["Senior Evaluation Lead", null],
    ["Principal Epidemiologist", "research"],
    ["Manager, Organizational Development", "people"],
    ["Chargée RH et Relation Agences (M/F/X)", "people"],
    ["PR Manager", "marketing"],
    ["Senior Manager, Workforce Management", "operations"],
    ["Fulfilment Associate", "operations"],
    ["Mission Manager", "operations"],
    ["Plant Manager", "operations"],
    ["GSOC Manager", "operations"],
    ["Lead Comcast Account Manger", "sales"],
    ["Industry Advisor, Healthcare", "sales"],
    ["Director, Pharmacovigilance Science", "clinical"],
    ["Molecular Geneticist", "research"],
    ["Analyst I, Falcon Complete", "engineering"],
    ["AR Follow-up", "finance"],
    ["Field Service Representative", "customer"],
    ["Healthcare Advocate", "customer"],
    ["Head of E-Commerce", "marketing"],
    ["Training Specialist", "people"],
    ["Director, Decision Science", "data"],
  ])("names %s %s when no department does", (title, fn) => {
    expect(classifyFunction(title)).toBe(fn);
    expect(classifyFunction(title, "Wizardry")).toBe(fn);
    expect(classifyFunction(title, "Product Management")).toBe("product");
  });

  it.each([
    "Art Coach",
    "Part-Time Production Teacher",
    "Customer Relations Trainer",
    "Virtual Biology Educator",
    "Lending Mentor",
    "Science Faculty Member; Chemistry",
  ])("names no function for teaching: %s", (title) => {
    expect(classifyFunction(title)).toBeNull();
  });

  it.each([
    "Director",
    "Vice President, Public Sector",
    "Senior Associate",
    "Staff Mission Formulation Lead",
    "Senior Manager, Lifecycle Management",
    "Commercial Fit-Out Manager",
    "Manager, Upstream Pilot Plant",
    "2027 Summer Intern, MS/PhD, Scenario Reconstruction",
    "Employee Referral",
  ])("leaves %s without a function", (title) => {
    expect(classifyFunction(title)).toBeNull();
  });

  it("reads AI in a title or department as no function of its own", () => {
    expect(classifyFunction("AI Strategist", "Customer Experience")).toBe(
      "customer"
    );
    expect(classifyFunction("Wizard", "Handshake AI")).toBeNull();
  });

  it("reads an economist as research before an AI department", () => {
    expect(
      classifyFunction("Economist, Atlas Benchmarks", "Handshake AI")
    ).toBe("research");
  });
});

describe("describedWorkplace", () => {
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

  it("says nothing of a perk, a denial or another sense of the words", () => {
    expect(
      [
        "Up to four weeks per year of fully remote work!",
        "Hybrid or remote work will not be considered.",
        "This position requires a hybrid mastery of Linux and hardware.",
        "Support people working remotely.",
        "This is not a remote or hybrid position and will require relocation.",
        "This role is not eligible for remote/hybrid work.",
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
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 19 }, () => null));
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
        ["Zero Day Engineer", "Austin, TX"],
      ].map(([title = "", places = ""]) => namedWorkplace(title, places))
    ).toStrictEqual(["onsite", "remote", "hybrid", "hybrid", "hybrid", null]);
  });
});
