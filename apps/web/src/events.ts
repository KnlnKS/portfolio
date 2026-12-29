import { CompanyRef } from "@portfolio/core/domain";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const PageEvent = UiSchema.TaggedEnum({
  ReachedCompany: { company: CompanyRef },
  ToggledHidden: { key: Schema.String },
  ToggledSaved: { key: Schema.String },
});
