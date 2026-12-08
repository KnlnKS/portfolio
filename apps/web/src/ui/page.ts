import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

export const Heading = <M>(
  h: Html.H<M>,
  title: string,
  link?: { readonly href: string; readonly text: string }
) =>
  h.section
    .class("band")
    .children(
      h.h1(title),
      link &&
        h.p
          .class("lede")
          .children(h.a.attr("href", link.href).children(link.text))
    );

export const Tally = <M, A, E>(
  h: Html.H<M>,
  result: AsyncResult.AsyncResult<A, E>,
  options: {
    readonly order: string;
    readonly unseen?: boolean;
    readonly things: string;
    readonly total: (found: A) => string;
  }
) =>
  h.p
    .class(
      "tally",
      options.unseen && !AsyncResult.isFailure(result) && "unseen"
    )
    .attr("role", AsyncResult.isFailure(result) ? "alert" : "status")
    .children(
      AsyncResult.match(result, {
        onFailure: () =>
          `The ${options.things} did not load. Reload to try again.`,
        onInitial: () => `Loading ${options.things}`,
        onSuccess: ({ value }) => [
          h.strong(options.total(value)),
          options.order,
        ],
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
