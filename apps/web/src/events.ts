import { CompanyRef } from "@portfolio/core/domain";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const JobTarget = Schema.Struct({
  key: Schema.String,
  requisition: Schema.String,
});
export type JobTarget = typeof JobTarget.Type;

export const PageEvent = UiSchema.TaggedEnum({
  ReachedCompany: { company: CompanyRef },
  ToggledHidden: { requisition: Schema.String },
  ToggledSaved: { requisition: Schema.String },
});
