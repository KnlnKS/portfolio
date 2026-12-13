import { load, url } from "virtual:app";

const INPUT = ["click", "keydown", "pointerdown", "pointerover", "touchstart"];

const SCRIPTED = "button:not([popovertarget], [type=submit])";

const adopting = new AbortController();
let unanswered: HTMLElement | null = null;

addEventListener(
  "click",
  ({ target }) => {
    unanswered =
      target instanceof Element ? target.closest<HTMLElement>(SCRIPTED) : null;
  },
  { capture: true, signal: adopting.signal }
);

const answer = () => {
  adopting.abort();
  unanswered?.click();
};

const hydrate = () => load().then((app) => app.hydrate(answer));

const prefetch = () => {
  const state = document.querySelector<HTMLElement>("#state")?.dataset.src;
  for (const href of state ? [url, state] : [url]) {
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = href;
    document.head.append(link);
  }
};

const hydrateOnInput = () => {
  const reached = new AbortController();
  const start = () => {
    reached.abort();
    void hydrate();
  };
  for (const type of INPUT) {
    addEventListener(type, start, {
      capture: true,
      passive: true,
      signal: reached.signal,
    });
  }
  requestIdleCallback(prefetch);
};

if (location.search) {
  void hydrate();
} else {
  hydrateOnInput();
}
