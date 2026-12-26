import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlCommand } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";

import { PageEvent } from "../src/events.ts";
import { JobsPage } from "../src/features/jobs/page.ts";
import { AppRoute } from "../src/routes.ts";
import { KEY, found, listing } from "./support.ts";

const browsing = {
  hour: 0,
  live: true,
  prefs: { hidden: [], saved: [] },
  reached: null,
  route: AppRoute.Jobs(),
  visit: 0,
};

const FOLDED = ["ramp-1", "ramp-2", "ramp-3"] as const;

const opened = (live: boolean, jobs = found) =>
  Effect.map(HtmlScene.make(JobsPage, { ...browsing, live }), (scene) =>
    scene.keepPending("overview").loaded("jobs", jobs)
  );

describe("JobsPage", () => {
  it.effect(
    "stands one row for every posting of a title, hides them all with it, and lists each on its own once opened",
    () =>
      Effect.gen(function* folded() {
        const scene = yield* opened(true, listing(...FOLDED));
        const titles = () =>
          scene.all(HtmlLocator.role("link", { name: "Engineer" })).length;
        expect(titles()).toBe(1);
        const toggle = (name: string, hidden: readonly string[]) =>
          scene
            .click(HtmlLocator.role("button", { name }))
            .emitted(PageEvent.ToggledHidden({ keys: FOLDED }))
            .resolve(HtmlCommand.Focus, { found: true })
            .props((props) => ({ ...props, prefs: { hidden, saved: [] } }));
        toggle("Hide", FOLDED);
        toggle("Undo", []);
        scene
          .click(HtmlLocator.role("button", { name: "+2 more" }))
          .resolve(HtmlCommand.Focus, { found: true });
        expect(titles()).toBe(3);
      })
  );

  it.effect("draws the rows without their buttons until the app is live", () =>
    Effect.gen(function* asleep() {
      const scene = yield* opened(false);
      scene.expect(HtmlLocator.role("link", { name: "Engineer" })).toExist();
      const buttons = () =>
        ["Save", "Hide"].map(
          (name) => scene.all(HtmlLocator.role("button", { name })).length
        );
      expect(buttons()).toStrictEqual([0, 0]);
      scene.props((props) => ({ ...props, live: true }));
      expect(buttons()).toStrictEqual([1, 1]);
    })
  );

  it.effect(
    "opens the saved jobs only once there are some, with a button that takes a click before that is known",
    () =>
      Effect.gen(function* starred() {
        const scene = yield* opened(false);
        const none = HtmlLocator.role("button", { name: "No saved jobs yet" });
        scene
          .expect(none)
          .toBeDisabled(false)
          .click(none)
          .expectIgnored()
          .props((props) => ({
            ...props,
            live: true,
            prefs: { hidden: [], saved: [KEY] },
          }))
          .click(HtmlLocator.role("button", { name: "Toggle saved jobs" }))
          .resolve(Router.PatchSearch, "navigated");
      })
  );

  it.effect(
    "keeps a job hidden a moment ago in the list, with an Undo, until the address changes",
    () =>
      Effect.gen(function* undone() {
        const scene = yield* opened(true);
        const hidden = () =>
          scene.current
            .queryInfo()
            .flatMap(({ args, name }) => (name === "jobs" ? [args] : []));
        scene
          .click(HtmlLocator.role("button", { name: "Hide" }))
          .emitted(PageEvent.ToggledHidden({ keys: [KEY] }))
          .resolve(HtmlCommand.Focus, { found: true })
          .props((props) => ({
            ...props,
            prefs: { hidden: [KEY], saved: [] },
          }));
        scene.expect(HtmlLocator.role("button", { name: "Undo" })).toExist();
        expect(hidden()).toMatchObject([{ hide: [] }]);
        scene.props((props) => ({ ...props, visit: 1 })).keepPending("jobs");
        expect(hidden()).toMatchObject([{ hide: [KEY] }]);
      })
  );
});
