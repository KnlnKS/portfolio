import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

export const firstmark: VcConnector = {
  investor: investor("FirstMark", "https://firstmark.com"),
  portfolio: getro(45_303),
};
