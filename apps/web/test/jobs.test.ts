import { describe, expect, it } from "@effect/vitest";
import type { JobGroups } from "@portfolio/core/domain";
import { Array as Arr, Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlCommand } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { PageEvent } from "../src/events.ts";
import { JobsPage } from "../src/features/jobs/page.ts";
import { IdentifyJob } from "../src/features/jobs/query.ts";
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
    scene.keepPending("overview").loaded("jobs", jobs)
  );

const preferenceList = (only: "saved" | "hidden") =>
  Effect.map(
    HtmlScene.make(JobsPage, {
      ...browsing,
      prefs: { ...browsing.prefs, [only]: [ID] },
      route: AppRoute.Jobs({ search: { only } }),
    }),
    (scene) => scene.keepPending("overview").loaded("jobs", found)
  );

const jobQuery = (scene: Effect.Success<ReturnType<typeof opened>>) =>
  scene.current.queryInfo().find(({ name }) => name === "jobs")?.args;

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
    "links a search result immediately and saves it under the employer's requisition",
    () =>
      Effect.gen(function* save() {
        const scene = yield* opened(true, unlinked(found));
        scene
          .expect(HtmlLocator.role("link", { name: "Engineer" }))
          .toHaveAttribute("href", "/go/ramp-1")
          .click(HtmlLocator.role("button", { name: "Save" }))
          .resolve(IdentifyJob, "ramp:42")
          .emitted(PageEvent.ToggledSaved({ requisition: "ramp:42" }));
      })
  );

  it.effect(
    "reports an unavailable posting instead of hiding another one",
    () =>
      Effect.gen(function* missing() {
        const scene = yield* opened(true, unlinked(found));
        scene
          .click(HtmlLocator.role("button", { name: "Hide" }))
          .resolve(IdentifyJob, null)
          .expect(HtmlLocator.role("alert"))
          .toExist();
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
          })
          .click(HtmlLocator.role("button", { name: "Hidden (0)" }))
          .expectIgnored()
          .click(HtmlLocator.role("button", { name: "Saved (1)" }))
          .resolve(Router.PatchSearch, "navigated");
      })
  );

  it.effect(
    "keeps an unsaved job available to save again until the address changes",
    () =>
      Effect.gen(function* held() {
        const scene = yield* preferenceList("saved");
        scene
          .expect(HtmlLocator.role("button", { name: "Hide" }))
          .toBeAbsent()
          .click(HtmlLocator.role("button", { name: "Unsave" }))
          .emitted(PageEvent.ToggledSaved({ requisition: ID }))
          .props((props) => ({ ...props, prefs: browsing.prefs }))
          .expect(HtmlLocator.role("button", { name: "Save" }))
          .toExist();
        expect(jobQuery(scene)).toMatchObject({
          only: "saved",
          held: [KEY],
          saved: [],
        });
        scene.props((props) => ({ ...props, visit: 1 })).keepPending("jobs");
        expect(jobQuery(scene)).toMatchObject({ held: [] });
      })
  );

  it.effect.each(["Hide", "Unhide"])(
    "%s replaces the row immediately and Undo restores it after results refresh",
    (action) =>
      Effect.gen(function* undone() {
        const unhide = action === "Unhide";
        const scene = yield* unhide
          ? preferenceList("hidden")
          : opened(true, unlinked(found));
        const button = HtmlLocator.role("button", { name: action });
        const title = HtmlLocator.role("link", { name: "Engineer" });
        const undo = HtmlLocator.role("button", { name: "Undo" });
        const toggle = PageEvent.ToggledHidden({ requisition: ID });
        const hidden = unhide ? [] : [ID];
        if (unhide) {
          scene
            .expect(HtmlLocator.role("button", { name: "Save" }))
            .toBeAbsent()
            .click(button);
        } else {
          scene.click(button).resolve(IdentifyJob, ID);
        }
        scene
          .emitted(toggle)
          .resolve(HtmlCommand.Focus, { found: true })
          .props((props) => ({ ...props, prefs: { hidden, saved: [] } }))
          .expect(title)
          .toBeAbsent()
          .expect(
            Locator.text(unhide ? "Unhidden: Engineer" : "Hidden: Engineer")
          )
          .toExist()
          .expect(undo)
          .toExist();
        expect(jobQuery(scene)).toMatchObject({ held: [KEY], hidden });
        scene
          .loaded("jobs", unlinked(found))
          .click(undo)
          .emitted(toggle)
          .resolve(HtmlCommand.Focus, { found: true })
          .props((props) => ({
            ...props,
            prefs: { hidden: unhide ? [ID] : [], saved: [] },
          }))
          .expect(undo)
          .toBeAbsent()
          .expect(title)
          .toExist()
          .expect(button)
          .toExist()
          .props((props) => ({ ...props, visit: 1 }))
          .keepPending("jobs");
        expect(jobQuery(scene)).toMatchObject({ held: [] });
      })
  );
});
