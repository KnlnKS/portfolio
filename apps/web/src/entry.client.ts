import { load, url } from "virtual:app";

const INPUT = ["click", "keydown", "pointerdown", "pointerover", "touchstart"];

const SCRIPTED = "button:not([popovertarget], [type=submit])";

addEventListener("focusin", ({ target }) => {
  const menu = document.querySelector<HTMLElement>(".menu > :popover-open");
  if (target instanceof Node && !menu?.parentElement?.contains(target)) {
    menu?.hidePopover();
  }
});

const search = document.querySelector<HTMLInputElement>(".search[autofocus]");
if (search?.value) {
  search.focus();
  search.setSelectionRange(search.value.length, search.value.length);
}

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

const touched = new AbortController();
const touch = () => {
  touched.abort();
};
for (const type of INPUT) {
  addEventListener(type, touch, {
    capture: true,
    passive: true,
    signal: touched.signal,
  });
}

const failAsThisScriptWould = () => {
  document
    .querySelector("script[type=module]")
    ?.dispatchEvent(new Event("error"));
};

const hydrate = () => {
  const loading = load();
  void loading.then((app) => app.hydrate(answer, touched.signal));
  loading.catch(failAsThisScriptWould);
};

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
  touched.signal.addEventListener("abort", hydrate);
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
  hydrate();
} else {
  hydrateOnInput();
}
