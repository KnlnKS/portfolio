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
const JOB_TITLE = ".job-row .title > span";

const showFullTitle = (target: HTMLElement | null) => {
  if (target && target.scrollWidth > target.clientWidth) {
    target.dataset.fullTitle = target.textContent;
    target.addEventListener(
      "pointerleave",
      () => {
        delete target.dataset.fullTitle;
      },
      { once: true }
    );
  }
};

addEventListener("pointerover", ({ target }) => {
  if (target instanceof HTMLSpanElement && target.matches(JOB_TITLE)) {
    showFullTitle(target);
  }
});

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
  showFullTitle(document.querySelector(`${JOB_TITLE}:hover`));
  unanswered?.click();
};

type Results = HTMLElement & {
  readonly started?: Map<string, Promise<Response>>;
};

const results = document.querySelector<Results>("[data-index]");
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
  const started = results?.started ?? new Map<string, Promise<Response>>();
  const state = document.querySelector<HTMLElement>("#state")?.dataset.src;
  for (const path of [index, state]) {
    if (!path || started.has(path)) {
      continue;
    }
    // @effect-diagnostics-next-line globalFetch:off -- the loader runs before Effect is downloaded
    const download = fetch(path, { priority: path === index ? "low" : "auto" });
    started.set(path, download);
    download.catch(() => started.delete(path));
  }
  const loading = load();
  void loading.then((app) => app.hydrate(answer, index, started));
  loading.catch(failAsThisScriptWould);
};

const remembersJobs = () => {
  try {
    return localStorage.length > 0;
  } catch {
    return false;
  }
};

if (index || location.search || remembersJobs()) {
  hydrate();
} else {
  for (const type of INPUT) {
    addEventListener(type, hydrate, {
      capture: true,
      passive: true,
      signal: pending.signal,
    });
  }
}
