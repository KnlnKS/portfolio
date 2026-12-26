import { Effect, Schema } from "effect";

import { fetchJson, maybe, paged } from "../http.ts";
import { annual, incremental, matches, placeName } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const SITE = "https://workforcenow.adp.com/mascsr/default";
const API = `${SITE}/careercenter/public/events/staffing/v1/job-requisitions`;
const FIRST_CENTER = "19000101_000001";
const JOBS_A_PAGE = 20;

const Rate = maybe(
  Schema.Struct({
    amountValue: maybe(Schema.Number),
    currencyCode: maybe(Schema.String),
  })
);

const Requisition = Schema.Struct({
  customFieldGroup: maybe(
    Schema.Struct({
      stringFields: Schema.Array(
        Schema.Struct({
          nameCode: Schema.Struct({ codeValue: Schema.String }),
          stringValue: maybe(Schema.String),
        })
      ),
    })
  ),
  itemID: Schema.String,
  payGradeRange: maybe(Schema.Struct({ maximumRate: Rate, minimumRate: Rate })),
  postDate: maybe(Schema.String),
  requisitionDescription: maybe(Schema.String),
  requisitionLocations: maybe(
    Schema.Array(
      Schema.Struct({
        address: maybe(
          Schema.Struct({
            cityName: maybe(Schema.String),
            countrySubdivisionLevel1: maybe(
              Schema.Struct({ codeValue: maybe(Schema.String) })
            ),
          })
        ),
        nameCode: maybe(Schema.Struct({ shortName: maybe(Schema.String) })),
      })
    )
  ),
  requisitionTitle: Schema.String,
});

const Requisitions = Schema.Struct({
  jobRequisitions: Schema.Array(Requisition),
  meta: Schema.Struct({ totalNumber: Schema.Int }),
});

const centerOf = (board: string) => {
  const [client = "", center = FIRST_CENTER] = board.split("/");
  return `cid=${client}&ccId=${center}&lang=en_US`;
};

const ENDS_IN_ITS_COUNTRY = /(?:^|, )([A-Z]{2})$/u;

export const adp: AtsConnector = {
  ats: "adp",
  find: (html) =>
    matches(
      html,
      /workforcenow\.adp\.com\/[^\s"'<>]*?\bcid=([\da-f-]{36})(?:[^\s"'<>]*?\bccId=(\w+))?/giu,
      ([, client = "", center = FIRST_CENTER]) =>
        `${client.toLowerCase()}/${center}`
    ),
  postings: incremental(
    "adp",
    (board) =>
      paged(
        (page) =>
          fetchJson(
            `${API}?${centerOf(board)}&$skip=${page * JOBS_A_PAGE + 1}`,
            Requisitions
          ),
        ({ meta }) => meta.totalNumber / JOBS_A_PAGE
      ).pipe(
        Effect.map((pages) =>
          pages.flatMap(({ jobRequisitions }) =>
            jobRequisitions.map((job) => ({ ...job, id: job.itemID }))
          )
        )
      ),
    Effect.fnUntraced(function* detail(board, job) {
      const center = centerOf(board);
      const { requisitionDescription } = yield* fetchJson(
        `${API}/${job.id}?${center}`,
        Requisition
      );
      const page = job.customFieldGroup?.stringFields.find(
        ({ nameCode }) => nameCode.codeValue === "ExternalJobID"
      )?.stringValue;
      const { maximumRate, minimumRate } = job.payGradeRange ?? {};
      return {
        department: "",
        description: requisitionDescription ?? "",
        id: job.id,
        locations: (job.requisitionLocations ?? []).map(
          ({ address, nameCode }) => {
            const place = placeName(
              address?.cityName,
              address?.countrySubdivisionLevel1?.codeValue
            );
            const name = nameCode?.shortName?.trim() ?? "";
            const country = ENDS_IN_ITS_COUNTRY.exec(name)?.[1];
            return {
              address: place,
              ...(country && { country }),
              name: name === country ? "" : name || place,
            };
          }
        ),
        pay: annual(
          minimumRate?.amountValue,
          maximumRate?.amountValue,
          minimumRate?.currencyCode ?? maximumRate?.currencyCode
        ),
        postedAt: job.postDate,
        title: job.requisitionTitle,
        url: `${SITE}/mdf/recruitment/recruitment.html?${center}${page ? `&jobId=${page}` : ""}`,
        workplace: null,
      };
    })
  ),
};
