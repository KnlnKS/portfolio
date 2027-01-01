import { companyOfKey } from "@portfolio/core/ids";
import { linksOf } from "@portfolio/core/snapshot";
import { Effect, Schema } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { Data } from "./data.ts";
import { AppRoute, postingPath } from "./routes.ts";

const posting = HttpRouter.schemaPathParams(
  Schema.Struct({
    key: Schema.String.check(
      Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)+(?:\.[a-z0-9]+)?$/u)
    ),
  })
);

export const Posting = HttpRouter.use(
  Effect.fnUntraced(function* postingRoute(router) {
    const data = yield* Data;
    yield* router.add(
      "GET",
      postingPath(":key"),
      Effect.gen(function* go() {
        const { key } = yield* posting;
        const slug = companyOfKey(key);
        const links = yield* data
          .read(linksOf(slug))
          .pipe(Effect.orElseSucceed(() => null));
        const url = links?.[key]?.url;
        return HttpServerResponse.redirect(
          url && /^https?:\/\//u.test(url)
            ? url
            : AppRoute.Company.href({ params: { slug } })
        );
      }).pipe(
        Effect.orElseSucceed(() => HttpServerResponse.empty({ status: 404 }))
      )
    );
  })
);
