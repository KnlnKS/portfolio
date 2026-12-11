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

export const Results = <M, A, E, C extends View.Children<M>>(
  h: Html.H<M>,
  result: AsyncResult.AsyncResult<A, E>,
  options: {
    readonly actions?: View.Children<M, never>;
    readonly list: (found: A) => C;
    readonly tally: (found: A) => string;
    readonly things: string;
    readonly total: (found: A) => number;
  }
) => {
  const found =
    AsyncResult.isSuccess(result) && options.total(result.value) > 0
      ? result.value
      : undefined;
  return h.div
    .class("body")
    .attr("aria-busy", `${result.waiting}`)
    .children(
      h.div.class("summary").children(
        h.p
          .attr("role", AsyncResult.isFailure(result) ? "alert" : "status")
          .children(
            AsyncResult.match(result, {
              onFailure: () =>
                `The ${options.things} did not load. Reload to try again.`,
              onInitial: () => `Loading ${options.things}`,
              onSuccess: () =>
                found
                  ? options.tally(found)
                  : `No ${options.things} match. Try fewer words or fewer filters.`,
            })
          ),
        options.actions
      ),
      found && options.list(found)
    );
};
