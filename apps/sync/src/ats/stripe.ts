import type { Workplace } from "@portfolio/core/domain";
import { Effect } from "effect";

import { fetchText, isMissing } from "../http.ts";
import { unaddressed } from "./connector.ts";
import type { Location, Pay, Posting } from "./connector.ts";
import { jobPostingsIn, stated } from "./structured.ts";

const NO_PLACE = /^(?:n\/?a|location|remote(?:\/hybrid)?|hybrid|sea|tor)?$/iu;

const listing = Effect.fnUntraced(function* listing(post: Posting) {
  const html = yield* fetchText(post.url);
  const detail = jobPostingsIn(html).find(
    (job) => job.identifier?.value === post.id
  );
  const url = detail?.url;
  if (
    !detail ||
    !url?.startsWith("https://stripe.com/careers/listing/") ||
    !url.endsWith(`/${post.id}`)
  ) {
    return [];
  }
  const { locations, pay, workplace } = stated(detail);
  const remote =
    workplace === "remote"
      ? [detail.applicantLocationRequirements ?? []]
          .flat()
          .map(({ name }) => unaddressed(name))
      : [];
  const hybrid = /at least 50% [^.]{0,64}local office/iu.test(html)
    ? "hybrid"
    : null;
  const office = /\bSDC\b/u.test(post.department) ? "onsite" : hybrid;
  const compensation = pay.map((range): Pay => {
    if (!/for sales roles, the range provided/iu.test(html)) {
      return range;
    }
    if (/>Team<\/h3><\/dt><dd[^>]*>Sales<\/dd>/iu.test(html)) {
      return { ...range, kind: "onTarget" };
    }
    return /\b(?:sales|solutions architect|commercial solutions)\b/iu.test(
      post.title
    )
      ? { ...range, kind: "baseOrTarget" }
      : range;
  });
  const options = (places: readonly Location[], model: Workplace | null) =>
    [
      ...Map.groupBy(
        places,
        ({ country, name }) =>
          compensation[0]?.currency !== "USD" ||
          country === "US" ||
          name === "United States"
      ),
    ].map(([paid, group]) => ({
      ...post,
      locations: group,
      pay: paid ? compensation : [],
      url,
      workplace: model,
    }));
  return [...options(locations, office), ...options(remote, "remote")];
});

export const stripeListings = (posts: readonly Posting[]) =>
  Effect.forEach(
    posts,
    (post) =>
      post.locations.every(({ name }) => NO_PLACE.test(name.trim())) &&
      post.url.startsWith("https://stripe.com/")
        ? listing(post).pipe(
            Effect.catchIf(isMissing, () => Effect.succeed([]))
          )
        : Effect.succeed([post]),
    { concurrency: 4 }
  ).pipe(Effect.map((rows) => rows.flat()));
