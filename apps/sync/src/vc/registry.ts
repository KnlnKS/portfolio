import { a16z } from "./a16z.ts";
import type { VcConnector } from "./connector.ts";
import { foundersFund } from "./founders-fund.ts";
import { insight } from "./insight.ts";
import { khosla } from "./khosla.ts";
import { lightspeed } from "./lightspeed.ts";
import { sequoia } from "./sequoia.ts";

export const investors: readonly VcConnector[] = [
  sequoia,
  a16z,
  lightspeed,
  khosla,
  foundersFund,
  insight,
];
