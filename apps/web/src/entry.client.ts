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

const link = (to: Partial<HTMLLinkElement>) =>
  Object.assign(document.createElement("link"), to);

const prefetch = () => {
  const state = document.querySelector<HTMLElement>("#state")?.dataset.src;
  for (const href of state ? [url, state] : [url]) {
    document.head.append(link({ href, rel: "prefetch" }));
  }
};

const preload = () => {
  document.head.append(
    link({ as: "script", crossOrigin: "anonymous", href: url, rel: "preload" })
  );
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
  if (link({}).relList.supports("prefetch")) {
    requestIdleCallback(prefetch);
  } else {
    addEventListener("load", preload);
  }
};

const remembersJobs = () => {
  try {
    return localStorage.length > 0;
  } catch {
    return false;
  }
};

if (location.search || remembersJobs()) {
  void hydrate();
} else {
  hydrateOnInput();
}
