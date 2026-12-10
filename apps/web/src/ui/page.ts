import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

export const Band = <M>(
  h: Html.H<M>,
  headline: View.Children<M, never>,
  ...rest: View.Children<M, never>
) =>
  h.section
    .class("band")
    .children(h.div.class("headline").children(headline), ...rest);

export const Heading = <M>(
  h: Html.H<M>,
  title: string,
  ...line: View.Children<M, never>
) => Band(h, [h.h1(title)], h.p.class("line").children(line));

export const Tally = <M, A, E>(
  h: Html.H<M>,
  result: AsyncResult.AsyncResult<A, E>,
  options: {
    readonly order: string;
    readonly things: string;
    readonly total: (found: A) => string;
  }
) =>
  h.p
    .class("unseen")
    .attr("role", AsyncResult.isFailure(result) ? "alert" : "status")
    .children(
      AsyncResult.match(result, {
        onFailure: () =>
          `The ${options.things} did not load. Reload to try again.`,
        onInitial: () => `Loading ${options.things}`,
        onSuccess: ({ value }) => `${options.total(value)}, ${options.order}`,
      })
    );

export const Results = <M, A, E, C extends View.Children<M>>(
  h: Html.H<M>,
  result: AsyncResult.AsyncResult<A, E>,
  children: (found: A) => C
) =>
  AsyncResult.isSuccess(result) &&
  h.div
    .class("body")
    .attr("aria-busy", `${result.waiting}`)
    .children(children(result.value));
