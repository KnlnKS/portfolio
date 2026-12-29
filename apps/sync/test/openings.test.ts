import { describe, expect, it } from "@effect/vitest";

import { isOpening } from "../src/openings.ts";

describe("isOpening", () => {
  it.each([
    "Early Careers Community - Register Interest",
    "Sample Job",
    "test",
    " Dummy  Posting ",
    "Sales Associate (Template)",
    "India Job Template",
    "Default TemplateWire Engineer",
    "Test Job 3",
    "Position 244-08",
    "Canada New hire - UPDATE TITLE",
    "Software Engineer Testtt",
  ])("refuses a posting that stands in for one: %s", (title) => {
    expect(isOpening(title)).toBe(false);
  });

  it.each([
    "Talent Pool",
    "Engineering Talent Community",
    "Software Engineer - Open Application",
    "Sales Development Representative (Future Opportunities)",
    "Future Engineering Opportunities",
    "All Future Mission Assignments - Propulsion",
    "General Interest Form",
    "General Applicant",
    "Don’t See Your Role?",
    "Didn't find your dream position ?!",
    "Couldn't find the right opportunity?",
    "Not seeing a role that fits you?",
    "Expression of Interest: Sales Representative",
    "Interested in Engineering?",
    "Join our team!",
    "Únete al equipo de Sofía",
    "Careers@Example",
    "Open Role",
    "Pitch Your Own Role",
    "<insert your dream job here>",
    "Engineering Resume Submission",
    "Banco de Talentos | Estágio",
    "Initiativbewerbung (m/w/d)",
    "쿠팡 인재풀 등록 (CS/CX 분야)",
    "オープンエントリー(日本)",
    "【カジュアル面談エントリー】",
    "🧡 Trabaja con Nosotros",
    "Are you interested in joining Acme (Auckland, NZ)?",
    "Send Us Your CV (human)",
    "Career Opportunities at [Acme]",
    "Initiative application",
  ])("refuses a call for anyone: %s", (title) => {
    expect(isOpening(title)).toBe(false);
  });

  it("refuses a page that turned out to be no job, which has no title", () => {
    expect(isOpening("")).toBe(false);
  });

  it.each([
    "Test Engineer",
    "Product Specialist, Models & Templates",
    "Sample Coordinator",
    "Talent Community Manager",
    "Director, Talent Network",
    "Open Source Engineer",
    "Application Engineer",
    "General Manager",
    "Account Executive (Don't See Your City? Apply Here!)",
    "NDT Technician - EVERGREEN",
    "Director of Futures & Prediction Markets",
    "Career Coach",
    "SALES job opportunities for GERMAN-speaking talent",
    "Position Controls Engineer",
  ])("keeps a job: %s", (title) => {
    expect(isOpening(title)).toBe(true);
  });
});
