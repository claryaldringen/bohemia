// Hlídka na cestě (docs/design/patrols.md – Pravidla 3 a 4; plán 2026-12-05-patrols – Úloha 1):
// stojící skupina výpravy s nastavením hlídání po směrech. Směr dovnitř vede ke dvorci vsi, které
// mapa patří (na mapě bez vsi ke středu mapy), ven opačně. Výchozí stav je „jen stojí“ – nastavení
// bez blokování ve výpravě není (`applyCommand` ho smaže).

import { sameCell, type GridCell } from '../village/people/world-grid';
import type { TollPlace } from '../village/types';
import type { Pos } from './march-grid';

/** Hlídání jednoho směru. */
export interface PatrolDirection {
  /** Hlídka v tomto směru nepouští zadarmo. */
  blocked: boolean;
  /** Poplatek v mincích, za který pustí cizí (0 = cizí projdou; jen s `blocked`). */
  feeCoins: number;
  /** Vlastní lidé vsi hlídky projdou zdarma (false = neprojdou vůbec; jen s `blocked`). */
  ownPass: boolean;
}

/** Nastavení hlídky – oba směry. */
export interface PatrolSettings {
  inward: PatrolDirection;
  outward: PatrolDirection;
}

/** Směr poutníka vůči hlídce. */
export type PatrolWay = 'inward' | 'outward';

/** Směr bez hlídání – pouští všechny. */
export const OPEN_DIRECTION: PatrolDirection = Object.freeze({
  blocked: false,
  feeCoins: 0,
  ownPass: true,
});

/** Blokuje hlídka některý směr? Bez nastavení ne – skupina jen stojí a čeká (`JOURNEY.waitDays`). */
export function patrolBlocks(s: PatrolSettings | undefined): boolean {
  return s !== undefined && (s.inward.blocked || s.outward.blocked);
}

/**
 * Úplné uzavření (plán 2026-12-05-patrols – Rozhodnutí plánu 10): oba směry blokované a vlastní lidé
 * neprojdou ani jedním – stojí-li taková hlídka vsi na mapě vsi, ves je zavřená (`villageClosure`).
 */
export function fullClosure(s: PatrolSettings): boolean {
  return s.inward.blocked && s.outward.blocked && !s.inward.ownPass && !s.outward.ownPass;
}

/**
 * Zavírají ves body hlídek vsi `points` (`PatrolRepository.ofVillage`)? Ano, stojí-li některý
 * s úplným uzavřením (`fullClosure`) na mapě vsi `cell` – pak `by`: `'steward'`, poslal-li všechny
 * takové hlídky správce (`bySteward`), jinak `'lord'` (hlídku vojvody správce neodvolá); jinak null.
 */
export function villageClosure(
  points: readonly Pick<JourneyPatrolSpot, 'cell' | 'settings' | 'bySteward'>[],
  cell: GridCell,
): 'lord' | 'steward' | null {
  const closing = points.filter((p) => sameCell(p.cell, cell) && fullClosure(p.settings));
  if (closing.length === 0) return null;
  return closing.every((p) => p.bySteward === true) ? 'steward' : 'lord';
}

/**
 * Platné nastavení (vstup od klienta i ze záměru): oba směry, přepínače boolean, poplatek celé
 * nezáporné bezpečné číslo. Pole navíc nevadí – dál jde kopie `cleanPatrolSettings`.
 */
export function validPatrolSettings(s: unknown): s is PatrolSettings {
  if (typeof s !== 'object' || s === null) return false;
  const { inward, outward } = s as Record<string, unknown>;
  return validDirection(inward) && validDirection(outward);
}

function validDirection(d: unknown): d is PatrolDirection {
  if (typeof d !== 'object' || d === null) return false;
  const { blocked, feeCoins, ownPass } = d as Record<string, unknown>;
  return (
    typeof blocked === 'boolean' &&
    typeof ownPass === 'boolean' &&
    Number.isSafeInteger(feeCoins) &&
    (feeCoins as number) >= 0
  );
}

/** Kopie platného nastavení jen s poli tvaru (do záměru a bodu výpravy nejde nic navíc). */
export function cleanPatrolSettings(s: PatrolSettings): PatrolSettings {
  const dir = (d: PatrolDirection): PatrolDirection => ({
    blocked: d.blocked,
    feeCoins: d.feeCoins,
    ownPass: d.ownPass,
  });
  return { inward: dir(s.inward), outward: dir(s.outward) };
}

/**
 * Stojící hlouček hlídky po kroku výpravy (`JourneyStep.patrols` – plán 2026-12-05-patrols,
 * Rozhodnutí plánu 3 a 4): kde stojí, kam dohlédne (`sightM` – `WAR.sight`, v hustém lese u hlídky
 * lesní) a cíl směru dovnitř (`target` – branka dvorce nejstarší živé vsi mapy, bez vsi střed mapy).
 */
export interface JourneyPatrolSpot {
  partyId: number;
  groupId: number;
  cell: GridCell;
  pos: Pos;
  sightM: number;
  target: Pos;
  settings: PatrolSettings;
  /** Hlídku poslal správce (Úloha 7). */
  bySteward?: true;
  /**
   * Osoby hloučku – id lidí domovské vsi, kteří v něm stojí (plán 2026-12-05-patrols, Úloha 12 –
   * vojsko proti hlídce: muži hlídky v boji, `patrolDefenders`). Chybí – bod uložený před Úlohou 12
   * (v boji za něj nikdo nestojí).
   */
  members?: number[];
}

/**
 * Bod registru hlídek (`PatrolRepository`) – stojící hlouček hlídky s výpravou, domovskou vsí,
 * rodem a hráčem. Klíč `${journeyId}:${groupId}` (`patrolKey`).
 */
export interface PatrolPoint extends JourneyPatrolSpot {
  key: string;
  journeyId: string;
  homeVillageId: string;
  houseId: string;
  playerId: string;
}

/**
 * Místo hlídky pro mýto u cesty (`TollPlace` – patrols.md, Rozhraní hlídky): mapa a bod, kde
 * hlouček stojí – zápisy schránky `toll-paid` / `caravan-turned` ho nesou do mýta roku vsi.
 */
export function tollPlaceOf(point: { cell: GridCell; pos: Pos }): TollPlace {
  return { cell: { x: point.cell.x, y: point.cell.y }, x: point.pos.x, z: point.pos.z };
}

/** Klíč bodu registru – hlouček `groupId` výpravy `journeyId`. */
export function patrolKey(journeyId: string, groupId: number): string {
  return `${journeyId}:${groupId}`;
}
