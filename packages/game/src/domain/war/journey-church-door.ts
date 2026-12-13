import type { GridCell } from '../village/people/world-grid';
import { FORTIFICATIONS } from '../village/rules/rules-fortifications';
import { plunderersIn } from './journey-plunder';
import { atSite } from './journey-site';
import type { JourneyGroup, JourneyState } from './journey-types';
import type { Pos } from './march-grid';
import { WAR } from './rules-war';

// Dveře kostela (groups.md – řádek 56; plán 2026-12-10-church-attack – Rozhodnutí plánu 5, Úloha 8):
// kostel s lidmi uvnitř má zavřené dveře; útočí-li skupina na zeď či dveře (`ChurchTarget.way:
// 'door'` – Otázka 2), vyrazí je prací jako bránu palisády (fortifications.md – Přechod hradby):
// `FORTIFICATIONS.assault.manHours.cutGate.palisade` mužohodin, u dveří (do `WAR.burn.reachM`, jako
// plenění) pracuje nejvýš `FORTIFICATIONS.assault.maxMen` mužů – živí, nezranění, ne zajatci
// (`plunderersIn`). Práce běží po taktech jako sekání pilíře mostu (`journey-bridge.ts`): za takt
// přibude `hoursPerTick` za každého muže, rozdělaná práce zůstává ve stavu výpravy
// (`JourneyChurch.doorManHours`), takže krok po 1 / 7 / 40 taktech dá týž výsledek. Obránci za
// zavřenými dveřmi práci nebrání. Stejnou práci dělají útočníci na dveřích dvorce s lidmi uvnitř
// (`journey-burn.ts`; manor.md – Druhy dvorce, Dveře) – `doorWork` je společná, mužohodiny dává volající.
// Jen det-math.

/** Technická mez, ne pravidlo: šum plovoucí čárky při součtu mužohodin po taktech. */
const EPS = 1e-9;

/** Místo dveří: mapa a bod (cíl útoku na kostel i na budovu). */
type DoorSite = { cell: GridCell; pos: Pos };

/** Záznam práce na dveřích (`JourneyChurch`, `JourneyDoor`). */
interface DoorJob {
  doorManHours?: number;
  doorBroken?: true;
}

/**
 * Takt práce na dveřích místa `at` (záznam výpravy `job`): muži hloučků `own`, kteří stojí u dveří
 * (do `WAR.burn.reachM`), nejvýš `FORTIFICATIONS.assault.maxMen`, živí, nezranění a ne zajatci,
 * přidají mužohodiny taktu (`hoursPerTick` za muže) do `doorManHours`; dosáhne-li práce
 * `needManHours`, dveře jsou vyražené (`doorBroken`). Vrátí, zda jsou dveře vyražené (i dřív).
 * Mutuje `job`.
 */
export function doorWork(
  s: JourneyState,
  own: readonly JourneyGroup[],
  at: DoorSite,
  job: DoorJob,
  needManHours: number,
  hoursPerTick: number,
): boolean {
  if (job.doorBroken) return true;
  const here = own.filter((g) => atSite(g, at, WAR.burn.reachM)).map((g) => g.id);
  const men = Math.min(plunderersIn(s, here).length, FORTIFICATIONS.assault.maxMen);
  if (men === 0) return false;
  job.doorManHours = Math.min(needManHours, (job.doorManHours ?? 0) + men * hoursPerTick);
  if (job.doorManHours < needManHours - EPS) return false;
  job.doorBroken = true;
  return true;
}
