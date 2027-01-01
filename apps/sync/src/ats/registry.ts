import { adp } from "./adp.ts";
import { ashby } from "./ashby.ts";
import { bamboohr } from "./bamboohr.ts";
import { breezy } from "./breezy.ts";
import { careers } from "./careers.ts";
import { comeet } from "./comeet.ts";
import type { Ats, AtsConnector, BoardRef } from "./connector.ts";
import { consider } from "./consider.ts";
import { deel } from "./deel.ts";
import { dover } from "./dover.ts";
import { gem } from "./gem.ts";
import { greenhouse } from "./greenhouse.ts";
import { hibob } from "./hibob.ts";
import { hosted } from "./hosted.ts";
import { inhire } from "./inhire.ts";
import { jazzhr } from "./jazzhr.ts";
import { jobvite } from "./jobvite.ts";
import { keka } from "./keka.ts";
import { leapsome } from "./leapsome.ts";
import { lever } from "./lever.ts";
import { listings } from "./listings.ts";
import { manatal } from "./manatal.ts";
import { oracle } from "./oracle.ts";
import { paycor } from "./paycor.ts";
import { paylocity } from "./paylocity.ts";
import { personio } from "./personio.ts";
import { phenom } from "./phenom.ts";
import { pinpoint } from "./pinpoint.ts";
import { polymer } from "./polymer.ts";
import { recruitee } from "./recruitee.ts";
import { rippling } from "./rippling.ts";
import { smartrecruiters } from "./smartrecruiters.ts";
import { teamtailor } from "./teamtailor.ts";
import { ukg } from "./ukg.ts";
import { workable } from "./workable.ts";
import { workday } from "./workday.ts";
import { yc } from "./yc.ts";
import { zoho } from "./zoho.ts";

export const connectors: Readonly<Record<Ats, AtsConnector>> = {
  adp,
  ashby,
  bamboohr,
  breezy,
  careers,
  comeet,
  consider,
  deel,
  dover,
  gem,
  greenhouse,
  hibob,
  hosted,
  inhire,
  jazzhr,
  jobvite,
  keka,
  leapsome,
  lever,
  listings,
  manatal,
  oracle,
  paycor,
  paylocity,
  personio,
  phenom,
  pinpoint,
  polymer,
  recruitee,
  rippling,
  smartrecruiters,
  teamtailor,
  ukg,
  workable,
  workday,
  yc,
  zoho,
};

export const isBackup = ({ ats }: BoardRef) => connectors[ats].backup === true;
