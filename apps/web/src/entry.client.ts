import { load } from "virtual:app";

const INPUT = [
  "click",
  "input",
  "keydown",
  "pointerdown",
  "pointerover",
  "touchstart",
];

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

const results = document.querySelector<HTMLElement>("[data-index]");
const index =
  results?.ariaBusy === "true" || !navigator.connection?.saveData
    ? results?.dataset.index
    : undefined;

const failAsThisScriptWould = () => {
  document
    .querySelector("script[type=module]")
    ?.dispatchEvent(new Event("error"));
};

const pending = new AbortController();
const hydrate = () => {
  pending.abort();
  const started = new Map<string, Promise<Response>>();
  if (index) {
    // @effect-diagnostics-next-line globalFetch:off -- the loader runs before Effect is downloaded
    const download = fetch(index);
    started.set(index, download);
    download.catch(() => started.delete(index));
  }
  const loading = load();
  void loading.then((app) => app.hydrate(answer, started));
  loading.catch(failAsThisScriptWould);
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
  for (const type of index ? [...INPUT, "load"] : INPUT) {
    addEventListener(type, hydrate, {
      capture: type !== "load",
      passive: true,
      signal: pending.signal,
    });
  }
}
