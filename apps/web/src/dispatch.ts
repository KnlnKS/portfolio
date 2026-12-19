import { Effect, Redacted } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

export const SYNC_WORKFLOW =
  "https://api.github.com/repos/KnlnKS/portfolio/actions/workflows/sync.yml/dispatches";

export const dispatchSync = (token: string) =>
  Effect.flatMap(HttpClient.HttpClient, (client) =>
    HttpClient.filterStatusOk(client).execute(
      HttpClientRequest.post(SYNC_WORKFLOW, {
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": "portfolio-cron",
          "x-github-api-version": "2022-11-28",
        },
      }).pipe(
        HttpClientRequest.bearerToken(Redacted.make(token)),
        HttpClientRequest.bodyJsonUnsafe({ ref: "main" })
      )
    )
  );
