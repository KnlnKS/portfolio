import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

export const threshold: VcConnector = {
  investor: investor("Threshold Ventures", "https://threshold.vc"),
  portfolio: consider("https://jobs.threshold.vc", "threshold-ventures"),
};
