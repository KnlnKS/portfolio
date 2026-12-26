import { ashby } from "./ashby.ts";
import { bamboohr } from "./bamboohr.ts";
import { breezy } from "./breezy.ts";
import { careers } from "./careers.ts";
import { comeet } from "./comeet.ts";
import type { Ats, AtsConnector, BoardRef } from "./connector.ts";
import { deel } from "./deel.ts";
import { dover } from "./dover.ts";
import { gem } from "./gem.ts";
import { greenhouse } from "./greenhouse.ts";
import { hibob } from "./hibob.ts";
import { jazzhr } from "./jazzhr.ts";
import { jobvite } from "./jobvite.ts";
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
  careers,
  comeet,
  deel,
  dover,
  gem,
  greenhouse,
  hibob,
  jazzhr,
  jobvite,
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

export const isBackup = ({ ats }: BoardRef) => connectors[ats].backup === true;
