import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { decodeDirectory } from "@portfolio/core/companies";
import {
  COMPANY_DIRECTORY,
  SNAPSHOT_DIRECTORY,
  gunzip,
} from "@portfolio/core/snapshot";
import { Context, Effect, FileSystem, Path } from "effect";
import { FetchHttpClient } from "effect/http";

import { dispose, handler } from "./dist/server/index.js";
import { ROBOTS, SITEMAP, sitemapOf } from "./sitemap.ts";
import { PRERENDERED, prerenderedFile } from "./src/pages.ts";

const ORIGIN = "http://prerender.invalid";
const FAILED = 'role="alert"';
const STATE = /<script type="application\/json" id="state">(.*?)<\/script>/su;

const prerender = Effect.gen(function* prerender() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const services = yield* Effect.context<FileSystem.FileSystem>();
  const client = path.join(import.meta.dirname, "dist/client");
  const assets: typeof fetch = (input) =>
    Effect.runPromiseWith(services)(
      fs
        .readFileString(
          path.join(
            client,
            new URL(input instanceof Request ? input.url : input).pathname
          )
        )
        .pipe(
          Effect.map((text) => new Response(text)),
          Effect.orElseSucceed(() => new Response(null, { status: 404 }))
        )
    );
  const context = Context.make(FetchHttpClient.Fetch, assets);
  const render = Effect.fn("render")(function* render(route: string) {
    const response = yield* Effect.promise(() =>
      handler(new Request(new URL(route, ORIGIN)), context)
    );
    const html = yield* Effect.promise(() => response.text());
    if (response.status !== 200 || html.includes(FAILED)) {
      return yield* Effect.die(
        `${route} rendered ${response.status} without its data. A page built without the snapshot would be served as if it had one. Fix: run the sync before building, so dist/client/data holds the snapshot.`
      );
    }
    return html;
  });
  const write = Effect.fn("write")(function* write(route: string) {
    const html = yield* render(route);
    const page = prerenderedFile(route);
    const state = page.replace(/\.html$/u, ".json");
    const [tag, json] = STATE.exec(html) ?? [];
    if (tag === undefined || json === undefined) {
      return yield* Effect.die(
        `${route} rendered without its state script. The page could not hydrate. Fix: render the app with HtmlServer's state, as entry.server.ts does.`
      );
    }
    const file = path.join(client, page);
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(path.join(client, state), json);
    return yield* fs.writeFileString(
      file,
      html.replace(
        tag,
        `<script type="application/json" id="state" data-src="${state}"></script>`
      )
    );
  });
  yield* Effect.forEach(PRERENDERED, write, { discard: true });
  yield* Effect.promise(dispose);
  const zipped = yield* fs.readFile(
    path.join(client, SNAPSHOT_DIRECTORY, COMPANY_DIRECTORY)
  );
  const directory = decodeDirectory(
    yield* gunzip(new Uint8Array(zipped).buffer)
  );
  yield* fs.writeFileString(
    path.join(client, SITEMAP),
    yield* sitemapOf(directory)
  );
  yield* fs.writeFileString(path.join(client, "robots.txt"), ROBOTS);
  yield* Effect.logInfo(
    `Prerendered ${PRERENDERED.join(", ")} and mapped ${directory.count} companies`
  );
});

NodeRuntime.runMain(prerender.pipe(Effect.provide(NodeServices.layer)));
