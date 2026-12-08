import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

export const thrive: VcConnector = {
  investor: investor("Thrive Capital", "https://www.thrivecap.com"),
  portfolio: getro(2105),
};
