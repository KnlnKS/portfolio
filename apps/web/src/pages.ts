import { AppRoute } from "./routes.ts";

export const PRERENDERED = [
  AppRoute.Jobs.href(),
  AppRoute.Companies.href(),
  AppRoute.Investors.href(),
];

export const prerenderedFile = (route: string) =>
  `/pages${route === "/" ? "/index" : route}.html`;

export const prerenderedFor = (request: Request) => {
  const url = new URL(request.url);
  return request.method === "GET" &&
    url.search === "" &&
    PRERENDERED.includes(url.pathname)
    ? new URL(prerenderedFile(url.pathname), url)
    : undefined;
};
