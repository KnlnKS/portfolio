import type { Ats } from "@portfolio/core/domain";

import { ashby } from "./ashby.ts";
import { bamboohr } from "./bamboohr.ts";
import { comeet } from "./comeet.ts";
import type { AtsConnector } from "./connector.ts";
import { dover } from "./dover.ts";
import { gem } from "./gem.ts";
import { greenhouse } from "./greenhouse.ts";
import { lever } from "./lever.ts";
import { rippling } from "./rippling.ts";
import { workable } from "./workable.ts";

export const connectors: Readonly<Record<Ats, AtsConnector>> = {
  ashby,
  bamboohr,
  comeet,
  dover,
  gem,
  greenhouse,
  lever,
  rippling,
  workable,
};
