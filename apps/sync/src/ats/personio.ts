import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { companiesAt, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const jobsIn = (xml: string, site: string) => {
  const $ = load(xml, { xml: true });
  return $("position")
    .toArray()
    .map((position) => {
      const field = (name: string) =>
        $(position).children(name).first().text().trim();
      const id = field("id");
      return {
        department: field("department"),
        description: $(position)
          .find("jobDescription > *")
          .toArray()
          .map((part) => $(part).text())
          .join("<p>"),
        id,
        locations: $(position)
          .find("office")
          .toArray()
          .map((office) => unaddressed($(office).text().trim())),
        pay: [],
        postedAt: field("createdAt"),
        title: field("name"),
        url: `${site}/job/${id}`,
        workplace: null,
      };
    });
};

export const personio: AtsConnector = {
  ats: "personio",
  find: companiesAt(String.raw`jobs\.personio\.(?:com|de|es)`),
  postings: (board) => {
    const site = `https://${board}.jobs.personio.de`;
    return Effect.map(
      Effect.all([
        fetchText(`${site}/xml?language=en`),
        fetchText(`${site}/xml`),
      ]),
      ([english, original]) => {
        const untranslated = new Map(
          jobsIn(original, site).map(({ description, id }) => [id, description])
        );
        return jobsIn(english, site).map((job) => ({
          ...job,
          description: job.description || (untranslated.get(job.id) ?? ""),
        }));
      }
    );
  },
};
