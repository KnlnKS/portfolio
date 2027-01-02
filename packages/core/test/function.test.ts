import { describe, expect, it } from "@effect/vitest";

import { classifyFunction } from "../src/function.ts";

describe("classifyFunction", () => {
  it("uses the corporate development specialty even when the reporting group is sales", () => {
    expect(
      classifyFunction("Senior Manager, Corporate Development", "Sales")
    ).toBe("finance");
  });
  it("keeps data leadership in data when it reports into engineering", () => {
    expect(
      classifyFunction("Director, Data & AI", "Engineering", "Technology")
    ).toBe("data");
  });
  it.each([
    [
      "Director, Business Strategy & Operations, Office of the General Counsel",
      "operations",
    ],
    ["Benefits and Payroll Manager", "people"],
    ["Digital Accessibility Auditor", "engineering"],
    ["CNC Machinist & Programmer", "trades"],
    ["Director, Keynotes & Executive Presentations", "marketing"],
    ["Manager of Complaints Team", "customer"],
    ["Head of Product Development Engineering", "engineering"],
    ["Údržbář/ka automatických linek", "trades"],
    ["Data Full Stack", "data"],
    ["AR&D - Metal Analysis Specialist", "research"],
    ["Depositary Account Manager (AVP)", "finance"],
    ["Workplace & Community Lead", "operations"],
    ["Site Reliability Operations Analyst - Legal", "operations"],
    ["Business Lead", "operations"],
    ["Agent Behavior Strategist", "product"],
    ["Quickflex Account Manager", "operations"],
    ["Senior Software Engineer, Payments", "engineering"],
    ["Solutions Engineer", "sales"],
    ["Product Manager, Growth", "product"],
    ["Senior Product Manager", "product"],
    ["Engineering Manager", "engineering"],
    ["VP of Marketing", "marketing"],
    ["Data Scientist Intern", "data"],
    ["Research Scientist", "research"],
    ["Member of Technical Staff, Product Designer", "design"],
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
    ["Forward Deployed UX Designer", "design"],
    ["Forward Deployed Product Designer", "design"],
    ["Forward Deployed Data Scientist", "data"],
    ["Forward Deployed Engineer - Software Engineer - Mexico", "engineering"],
    ["Forward Deployed Software Engineer", "engineering"],
    ["Forward-Deployed Software Engineer", "engineering"],
    ["Forward Deployed Software Engineering Manager", "engineering"],
    ["Staff Software Engineer -Tax Setup", "engineering"],
    ["SoC Micro-Architect & RTL Designer", "engineering"],
    ["Director of Product Security", "engineering"],
    ["Senior Director, Product, Ads", "product"],
    ["Commercial Contracts Lawyer", "legal"],
    ["IT Support Specialist", "it"],
    ["Retail Sales Associate (Seattle Premium Outlets)", "retail"],
    ["Shift Lead", "retail"],
    ["Assistant Shift Manager (Night)", "retail"],
    ["Shift Leaders - Part Time", "retail"],
    ["Grocery Shift Supervisor", "retail"],
    ["Night Shift Team Leader", "retail"],
    ["Senior IT Support Engineer (Shift Lead)", "retail"],
    ["Shift Coordinator, Humanoid Robot Operations", "retail"],
    ["Shift-Lead/Supervisor, Manufacturing", "retail"],
    ["Lead Software Engineer - Night Shift", "engineering"],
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
    ["Team Member (Part Time)", "Retail - West", "retail"],
    ["Shift Lead, DashMart", "Operations", "retail"],
    ["Shift Leader", "Customer Support", "retail"],
    ["Logistics Shift Manager", "Logistics", "retail"],
    [
      "Vice President, Development Asset Leader, Liver Franchise",
      "R&D Executive",
      "clinical",
    ],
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
    expect(
      classifyFunction("Authentication Associate", "Authenticator Team")
    ).toBe("operations");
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

it.each([
  ["Specialist I - Technical Revenue Recognition", "finance"],
  ["L&D Program Manager - Early Career Onboarding", "people"],
  ["Intern Program Manager (12 month contract)", "people"],
  ["Contract Manager", "legal"],
  ["Specialist - Contract Management", "legal"],
  ["Counsel, Contracts", "legal"],
  ["Contract Olfactory Panelist", "research"],
  ["Expert: Healthcare (Contract, Remote)", "clinical"],
  ["Expert: Interactive Coding (Contract, Remote)", "engineering"],
  ["Market Associate (Fixed-Term Contract)", "sales"],
  ["Organized Play Specialist (Contract)", "operations"],
  ["技术美术，渲染 (Contract)", "design"],
  ["销售运营经理 (Contract)", "sales"],
  ["Founding Growth Lead (Contract-to-Hire)", "marketing"],
  ["Contract Narrative Writer (Part-time)", "marketing"],
  ["Generalist (Contract)", null],
])("reads the specialty in %s", (title, fn) => {
  expect(classifyFunction(title)).toBe(fn);
});
