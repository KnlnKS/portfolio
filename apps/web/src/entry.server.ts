import { Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { document } from "virtual:effect/ui/document";

import { DEV_PORT } from "./data.ts";
import { pages } from "./pages.ts";

// The entry `vite dev` renders pages with. Production runs `worker.ts`.
export default pages({
  document,
  origin: `http://localhost:${DEV_PORT}`,
}).pipe(Layer.provide(FetchHttpClient.layer));

export const prerender: readonly string[] = [];
