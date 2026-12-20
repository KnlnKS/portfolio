import type { Ats } from "@portfolio/core/domain";

import { ashby } from "./ashby.ts";
import { bamboohr } from "./bamboohr.ts";
import { breezy } from "./breezy.ts";
import { comeet } from "./comeet.ts";
import type { AtsConnector } from "./connector.ts";
import { deel } from "./deel.ts";
import { dover } from "./dover.ts";
import { gem } from "./gem.ts";
import { greenhouse } from "./greenhouse.ts";
import { hibob } from "./hibob.ts";
import { leapsome } from "./leapsome.ts";
import { lever } from "./lever.ts";
import { recruitee } from "./recruitee.ts";
import { rippling } from "./rippling.ts";
import { smartrecruiters } from "./smartrecruiters.ts";
import { teamtailor } from "./teamtailor.ts";
import { workable } from "./workable.ts";
import { workday } from "./workday.ts";
import { yc } from "./yc.ts";

export const connectors: Readonly<Record<Ats, AtsConnector>> = {
  ashby,
  bamboohr,
  breezy,
  comeet,
  deel,
  dover,
  gem,
  greenhouse,
  hibob,
  leapsome,
  lever,
  recruitee,
  rippling,
  smartrecruiters,
  teamtailor,
  workable,
  workday,
  yc,
};
