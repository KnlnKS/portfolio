import { CompanyRef } from "@portfolio/core/domain";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const PageEvent = UiSchema.TaggedEnum({
  ReachedCompany: { company: CompanyRef },
  ToggledHidden: { keys: Schema.Array(Schema.String) },
  ToggledSaved: { key: Schema.String },
});
