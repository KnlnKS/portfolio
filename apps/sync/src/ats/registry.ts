import type { Ats } from "@portfolio/core/domain";

import { ashby } from "./ashby.ts";
import type { AtsConnector } from "./connector.ts";
import { greenhouse } from "./greenhouse.ts";
import { lever } from "./lever.ts";
import { rippling } from "./rippling.ts";
import { workday } from "./workday.ts";

export const connectors: Readonly<Record<Ats, AtsConnector>> = {
  ashby,
  greenhouse,
  lever,
  rippling,
  workday,
};
