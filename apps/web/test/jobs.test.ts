import { describe, expect, it } from "@effect/vitest";
import type { JobGroups } from "@portfolio/core/domain";
import { Array as Arr, Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlCommand } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { DataError } from "../src/data.ts";
import { PageEvent } from "../src/events.ts";
import { JobsPage } from "../src/features/jobs/page.ts";
import { AppRoute } from "../src/routes.ts";
import { KEY, found, listing } from "./support.ts";

const ID = `ramp:${KEY}`;
const browsing = {
  hour: 0,
  live: true,
  prefs: { hidden: [], saved: [] },
  reached: null,
  route: AppRoute.Jobs(),
  visit: 0,
};

const actions = ["Save", "Hide"].map((name) =>
  HtmlLocator.role("button", { name })
);

const opened = (live: boolean, jobs = found) =>
  Effect.map(HtmlScene.make(JobsPage, { ...browsing, live }), (scene) =>
    scene.keepPending("overview").loaded("jobs", { ...jobs, without: [] })
  );

const unlinked = (jobs: JobGroups): JobGroups => ({
  ...jobs,
  groups: jobs.groups.map((group) => ({
    ...group,
    rows: group.rows.map(
      Arr.map((row) => ({ ...row, requisition: null, url: null }))
    ),
  })),
});

describe("JobsPage", () => {
  it.effect(
    "offers Save and Hide for each posting only after expanding a group",
    () =>
      Effect.gen(function* folded() {
        const scene = yield* opened(true, listing(KEY, "ramp-2", "ramp-3"));
        const counts = () => actions.map((button) => scene.all(button).length);
        expect(counts()).toStrictEqual([0, 0]);
        scene
          .click(HtmlLocator.role("button", { name: "View 3 postings" }))
          .resolve(HtmlCommand.Focus, { found: true });
        expect(counts()).toStrictEqual([3, 3]);
      })
  );

  it.effect(
    "lists a job at once and links it when its company's links arrive",
    () =>
      Effect.gen(function* linking() {
        const scene = yield* opened(true, unlinked(found));
        const linked = () =>
          scene.all(HtmlLocator.role("link", { name: "Engineer" })).length;
        scene.expect(Locator.text("Engineer")).toExist();
        expect(linked()).toBe(0);
        expect(actions.flatMap((action) => scene.all(action))).toHaveLength(0);
        scene.loaded(
          "links",
          { slug: "ramp" },
          { [KEY]: { requisition: ID, url: "https://a.co/1" } }
        );
        scene
          .expect(HtmlLocator.role("link", { name: "Engineer" }))
          .toHaveAttribute("href", "https://a.co/1");
      })
  );

  it.effect(
    "opens the company of a job whose link is gone or did not load",
    () =>
      Effect.gen(function* unanswered() {
        const scene = yield* opened(true, unlinked(found));
        const toCompany = () =>
          scene
            .expect(HtmlLocator.role("link", { name: "Engineer" }))
            .toHaveAttribute("href", "/companies/ramp");
        scene.loaded("links", { slug: "ramp" }, {});
        toCompany();
        scene.loadFailed(
          "links",
          { slug: "ramp" },
          new DataError({ path: "links/0000.bin" })
        );
        toCompany();
      })
  );

  it.effect("draws the rows without their buttons until the app is live", () =>
    Effect.gen(function* asleep() {
      const scene = yield* opened(false);
      scene.expect(HtmlLocator.role("link", { name: "Engineer" })).toExist();
      const counts = () => actions.map((button) => scene.all(button).length);
      expect(counts()).toStrictEqual([0, 0]);
      scene.props((props) => ({ ...props, live: true }));
      expect(counts()).toStrictEqual([1, 1]);
    })
  );

  it.effect(
    "opens the saved jobs only once there are some, with a button that takes a click before that is known",
    () =>
      Effect.gen(function* starred() {
        const scene = yield* opened(false);
        const none = HtmlLocator.role("button", { name: "Saved (0)" });
        scene
          .expect(none)
          .toBeDisabled(false)
          .click(none)
          .expectIgnored()
          .props((props) => ({
            ...props,
            live: true,
            prefs: { hidden: ["gone-hidden"], saved: [ID, "gone-saved"] },
          }))
          .loaded("jobs", {
            ...found,
            counts: { ...found.counts, only: { saved: 1, hidden: 0 } },
            without: [],
          })
          .click(HtmlLocator.role("button", { name: "Hidden (0)" }))
          .expectIgnored()
          .click(HtmlLocator.role("button", { name: "Saved (1)" }))
          .resolve(Router.PatchSearch, "navigated");
      })
  );

  it.effect.each(["saved", "hidden"] as const)(
    "keeps the last %s job available to toggle back until the address changes",
    (only) =>
      Effect.gen(function* held() {
        const saved = only === "saved";
        const scene = yield* HtmlScene.make(JobsPage, {
          ...browsing,
          prefs: { ...browsing.prefs, [only]: [ID] },
          route: AppRoute.Jobs({ search: { only } }),
        });
        const asked = () =>
          scene.current.queryInfo().find(({ name }) => name === "jobs")?.args;
        scene.keepPending("overview").loaded("jobs", { ...found, without: [] });
        expect(
          scene.all(
            HtmlLocator.role("button", { name: saved ? "Hide" : "Save" })
          )
        ).toHaveLength(0);
        scene
          .click(
            HtmlLocator.role("button", { name: saved ? "Unsave" : "Unhide" })
          )
          .emitted(
            saved
              ? PageEvent.ToggledSaved({ requisition: ID })
              : PageEvent.ToggledHidden({ requisition: ID })
          )
          .props((props) => ({ ...props, prefs: browsing.prefs }));
        expect(asked()).toMatchObject({ only, held: [KEY], [only]: [] });
        scene
          .expect(HtmlLocator.role("button", { name: saved ? "Save" : "Hide" }))
          .toExist();
        scene.props((props) => ({ ...props, visit: 1 })).keepPending("jobs");
        expect(asked()).toMatchObject({ only, held: [] });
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
          .emitted(PageEvent.ToggledHidden({ requisition: ID }))
          .resolve(HtmlCommand.Focus, { found: true })
          .props((props) => ({
            ...props,
            prefs: { hidden: [ID], saved: [] },
          }));
        scene.expect(HtmlLocator.role("button", { name: "Undo" })).toExist();
        expect(hidden()).toMatchObject([{ held: [KEY], hidden: [ID] }]);
        scene.props((props) => ({ ...props, visit: 1 })).keepPending("jobs");
        expect(hidden()).toMatchObject([{ held: [], hidden: [ID] }]);
      })
  );
});
