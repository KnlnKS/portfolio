import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

export const atomico: VcConnector = {
  investor: investor("Atomico", "https://atomico.com"),
  portfolio: getro(36_986),
};
