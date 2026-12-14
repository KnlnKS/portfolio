import { describe, expect, it } from "@effect/vitest";
import type { JobGroups } from "@portfolio/core/domain";
import { Effect } from "effect";
import { HtmlCommand } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";

import { JobsPage } from "../src/features/jobs/page.ts";
import { PrefsEvent } from "../src/prefs.ts";
import { AppRoute } from "../src/routes.ts";

const KEY = "ramp-1";

const found: JobGroups = {
  companies: 1,
  counts: { fn: [], investors: [], level: [], status: [], workplace: [] },
  groups: [
    {
      company: {
        domain: "ramp.com",
        investors: [],
        name: "Ramp",
        slug: "ramp",
      },
      rows: [
        {
          age: 0,
          fn: null,
          key: KEY,
          level: null,
          location: "",
          salary: "",
          title: "Engineer",
          url: "https://jobs.ashbyhq.com/ramp/1",
          workplace: "onsite",
        },
      ],
      total: 1,
    },
  ],
  jobs: 1,
};

describe("JobsPage", () => {
  it.effect("draws the rows without their buttons until the app is live", () =>
    Effect.gen(function* asleep() {
      const scene = yield* HtmlScene.make(JobsPage, {
        live: false,
        prefs: { hidden: [], saved: [] },
        route: AppRoute.Jobs(),
        visit: 0,
      });
      scene.keepPending("overview").loaded("jobs", found);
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
    "keeps a job hidden a moment ago in the list, with an Undo, until the address changes",
    () =>
      Effect.gen(function* undone() {
        const scene = yield* HtmlScene.make(JobsPage, {
          live: true,
          prefs: { hidden: [], saved: [] },
          route: AppRoute.Jobs(),
          visit: 0,
        });
        const hidden = () =>
          scene.current
            .queryInfo()
            .flatMap(({ args, name }) => (name === "jobs" ? [args] : []));
        scene
          .keepPending("overview")
          .loaded("jobs", found)
          .click(HtmlLocator.role("button", { name: "Hide" }))
          .emitted(PrefsEvent.ToggledHidden({ key: KEY }))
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
