import { classifyWorkplace } from "@portfolio/core/classify";
import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { annual, matches, maybe } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const API = "https://api.rippling.com/platform/api/ats/v2/board";
const SLUG = String.raw`([a-z0-9][\w.-]*)`;

const List = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      department: maybe(Schema.Struct({ name: maybe(Schema.String) })),
      id: Schema.String,
      locations: maybe(
        Schema.Array(
          Schema.Struct({
            name: maybe(Schema.String),
            workplaceType: maybe(Schema.String),
          })
        )
      ),
      name: Schema.String,
      url: Schema.String,
    })
  ),
  totalPages: Schema.Number,
});

const Detail = Schema.Struct({
  createdOn: maybe(Schema.String),
  description: maybe(
    Schema.Struct({ company: maybe(Schema.String), role: maybe(Schema.String) })
  ),
  // The API's `id` holds the human-readable label ("Salaried, full-time").
  employmentType: maybe(Schema.Struct({ id: maybe(Schema.String) })),
  payRangeDetails: maybe(
    Schema.Array(
      Schema.Struct({
        currency: maybe(Schema.String),
        frequency: maybe(Schema.String),
        rangeEnd: maybe(Schema.Number),
        rangeStart: maybe(Schema.Number),
      })
    )
  ),
});

// Without `groupJobsByLocation` the list repeats a job once per location.
const page = (board: string, number: number) =>
  fetchJson(
    `${API}/${board}/jobs?page=${number}&pageSize=1000&groupJobsByLocation=true`,
    List
  );

export const rippling: AtsConnector = {
  ats: "rippling",
  find: (html) => [
    ...matches(
      html,
      new RegExp(
        `ats\\.rippling\\.com/(?:[a-z]{2}-[A-Z]{2}/)?(?:embed/|api/v\\d/board/)?(?!api/|embed/)${SLUG}/jobs`,
        "giu"
      )
    ),
    ...matches(
      html,
      new RegExp(
        `boardId\\s*=\\s*['"]${SLUG}['"](?=[\\s\\S]{0,1500}ats\\.rippling\\.com/embed/)`,
        "giu"
      )
    ),
  ],
  postings: Effect.fn("rippling.postings")(function* postings(board, known) {
    const first = yield* page(board, 0);
    const rest = yield* Effect.forEach(
      Array.from(
        { length: Math.max(0, first.totalPages - 1) },
        (_, at) => at + 1
      ),
      (number) => page(board, number)
    );
    const items = [first, ...rest].flatMap((list) => list.items);

    // The list carries no description, date or pay: one request per new job.
    return yield* Effect.forEach(
      items,
      (item) => {
        const seen = known.get(item.id);
        return seen
          ? Effect.succeed(seen)
          : fetchJson(`${API}/${board}/jobs/${item.id}`, Detail).pipe(
              Effect.map((detail) => {
                const [pay] = detail.payRangeDetails ?? [];
                return {
                  department: item.department?.name ?? "",
                  description: `${detail.description?.company ?? ""}${detail.description?.role ?? ""}`,
                  employment: detail.employmentType?.id ?? "",
                  id: item.id,
                  locations: (item.locations ?? []).map(
                    ({ name }) => name ?? ""
                  ),
                  postedAt: detail.createdOn ?? undefined,
                  salary: annual(
                    pay?.rangeStart,
                    pay?.rangeEnd,
                    pay?.currency,
                    pay?.frequency === "HOUR" ? "hour" : "year"
                  ),
                  title: item.name,
                  url: item.url,
                  workplace: classifyWorkplace(
                    item.locations?.[0]?.workplaceType ?? ""
                  ),
                };
              })
            );
      },
      { concurrency: 6 }
    );
  }),
};
