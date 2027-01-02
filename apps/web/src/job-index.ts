import {
  BROTLI_JOB_INDEX,
  ENCODED_JOBS,
  JOB_INDEX,
  SNAPSHOT_DIRECTORY,
} from "@portfolio/core/snapshot";

import { assetRequest, served } from "./assets.ts";

const directory = `/${SNAPSHOT_DIRECTORY}/`;

type ClientRequest = Request & {
  readonly cf?: { readonly clientAcceptEncoding?: string | null };
};

const coding = /^(br|gzip|\*)(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/u;

const encodingFor = (accepted: string) => {
  const weights = new Map<string, number>();
  for (const item of accepted.toLowerCase().split(",")) {
    const [, name, quality = "1"] = coding.exec(item.trim()) ?? [];
    if (name) {
      weights.set(name, Number(quality));
    }
  }
  const other = weights.get("*") ?? 0;
  const br = weights.get("br") ?? other;
  const gzip = weights.get("gzip") ?? other;
  if (br + gzip === 0) {
    return null;
  }
  return br >= gzip ? "br" : "gzip";
};

export const serveJobIndex = (
  request: ClientRequest,
  assets: { readonly fetch: (url: URL, init: RequestInit) => Promise<Response> }
) => {
  const url = new URL(request.url);
  if (
    url.pathname !== directory + ENCODED_JOBS ||
    (request.method !== "GET" && request.method !== "HEAD")
  ) {
    return null;
  }
  const accepted =
    request.cf?.clientAcceptEncoding ??
    request.headers.get("accept-encoding") ??
    "";
  const encoding = encodingFor(accepted);
  if (!encoding) {
    return Promise.resolve(new Response(null, { status: 406 }));
  }
  url.pathname = directory + (encoding === "br" ? BROTLI_JOB_INDEX : JOB_INDEX);
  return assets.fetch(url, assetRequest(request)).then((asset) => {
    if (!served(asset)) {
      return asset;
    }
    const headers = new Headers(asset.headers);
    if (asset.ok) {
      headers.set("Content-Encoding", encoding);
    }
    headers.set("Vary", "Accept-Encoding");
    headers.set("Cache-Control", "public, max-age=600, no-transform");
    const init = { headers, status: asset.status, encodeBody: "manual" };
    return new Response(asset.body, init);
  });
};
