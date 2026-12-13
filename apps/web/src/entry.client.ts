import url from "virtual:app-url";

const INPUT = [
  "focusin",
  "keydown",
  "pointerdown",
  "pointerover",
  "touchstart",
];

const hydrate = () => import("./hydrate.ts").then((module) => module.hydrate());

const prefetch = () => {
  const link = document.createElement("link");
  link.rel = "modulepreload";
  link.href = url;
  document.head.append(link);
};

const hydrateOnInput = () => {
  const stop = new AbortController();
  const start = () => {
    stop.abort();
    void hydrate();
  };
  for (const type of INPUT) {
    addEventListener(type, start, {
      capture: true,
      passive: true,
      signal: stop.signal,
    });
  }
  requestIdleCallback(prefetch);
};

if (location.search) {
  void hydrate();
} else {
  hydrateOnInput();
}
