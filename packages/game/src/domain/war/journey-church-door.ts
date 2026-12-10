import { FORTIFICATIONS } from '../village/rules/rules-fortifications';
import { plunderersIn } from './journey-plunder';
import { atSite } from './journey-site';
import type { ChurchTarget, JourneyChurch, JourneyGroup, JourneyState } from './journey-types';
import { WAR } from './rules-war';

// Dveře kostela (groups.md – řádek 56; plán 2026-12-10-church-attack – Rozhodnutí plánu 5, Úloha 8):
// kostel s lidmi uvnitř má zavřené dveře; útočí-li skupina na zeď či dveře (`ChurchTarget.way:
// 'door'` – Otázka 2), vyrazí je prací jako bránu palisády (fortifications.md – Přechod hradby):
// `FORTIFICATIONS.assault.manHours.cutGate.palisade` mužohodin, u dveří (do `WAR.burn.reachM`, jako
// plenění) pracuje nejvýš `FORTIFICATIONS.assault.maxMen` mužů – živí, nezranění, ne zajatci
// (`plunderersIn`). Práce běží po taktech jako sekání pilíře mostu (`journey-bridge.ts`): za takt
// přibude `hoursPerTick` za každého muže, rozdělaná práce zůstává ve stavu výpravy
// (`JourneyChurch.doorManHours`), takže krok po 1 / 7 / 40 taktech dá týž výsledek. Obránci za
// zavřenými dveřmi práci nebrání. Jen det-math.

/** Mužohodiny vyražení dveří – brána palisády. */
const DOOR_MAN_HOURS = FORTIFICATIONS.assault.manHours.cutGate.palisade;

/** Technická mez, ne pravidlo: šum plovoucí čárky při součtu mužohodin po taktech. */
const EPS = 1e-9;

/**
 * Takt práce na dveřích kostela cíle `t` (záznam výpravy `job`): muži hloučků `own`, kteří stojí
 * u dveří (do `WAR.burn.reachM`), nejvýš `FORTIFICATIONS.assault.maxMen`, živí, nezranění a ne
 * zajatci, přidají mužohodiny taktu (`hoursPerTick` za muže) do `doorManHours`; dosáhne-li práce
 * `cutGate.palisade`, dveře jsou vyražené (`doorBroken`). Vrátí, zda jsou dveře vyražené (i dřív).
 * Mutuje `job`.
 */
export function doorStep(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  job: JourneyChurch,
  hoursPerTick: number,
): boolean {
  if (job.doorBroken) return true;
  const at = own.filter((g) => atSite(g, t, WAR.burn.reachM)).map((g) => g.id);
  const men = Math.min(plunderersIn(s, at).length, FORTIFICATIONS.assault.maxMen);
  if (men === 0) return false;
  job.doorManHours = Math.min(DOOR_MAN_HOURS, (job.doorManHours ?? 0) + men * hoursPerTick);
  if (job.doorManHours < DOOR_MAN_HOURS - EPS) return false;
  job.doorBroken = true;
  return true;
}
