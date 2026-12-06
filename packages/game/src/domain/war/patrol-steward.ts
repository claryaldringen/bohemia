// Hlídky správce při moru (patrols.md – Pravidla 10, Rozhodnutí plánu 11; plán 2026-12-05-patrols –
// Úloha 7): po jednom hlídači na každou cestu z vsi k okraji mapy – výstupy hotových zemských stezek
// (`trailExitsOf`) a cest vsi ke kraji mapy (`edgeDirectionAt`) – na místo `ROAD_PATROL.stewardGuardM`
// od branky dvorce směrem k výstupu, s úplným uzavřením (`STEWARD_CLOSURE`). Kdo a kdy je posílá:
// úloha světa `stepStewardGuards` (application/steward-guards.ts).

import type { Landscape } from '../landscape';
import { edgeDirectionAt } from '../village/paths/road-anchors';
import { trailExitsOf } from '../village/trade/trail-exits';
import type { VillageState } from '../village/types';
import type { Pos } from './march-grid';
import type { PatrolDirection, PatrolSettings } from './patrol-types';
import { ROAD_PATROL } from './rules-war';

const CLOSED_DIRECTION: PatrolDirection = Object.freeze({
  blocked: true,
  feeCoins: ROAD_PATROL.stewardFeeCoins,
  ownPass: false,
});

/**
 * Nastavení hlídky správce: úplné uzavření (`fullClosure` – oba směry blokované, vlastní lidé
 * neprojdou) s nesmyslně vysokým poplatkem pro cizí (patrols.md – Pravidla 10).
 */
export const STEWARD_CLOSURE: PatrolSettings = Object.freeze({
  inward: CLOSED_DIRECTION,
  outward: CLOSED_DIRECTION,
});

/**
 * Výstupy vsi k okraji mapy (body na kraji, souřadnice mapy): každá hotová zemská stezka (`edge`
 * výstupu), pak živé cesty vsi, které končí u kraje mapy (`edgeDirectionAt` – pás jako kotvy
 * cest), jeden výstup na směr – konec cesty; cesta ke straně, kterou opouští stezka, jde po stezce
 * a hlídače navíc nemá (návrh Clauda). Trasy domácností se neukládají (plán cest ke stavbám,
 * Úloha 13 – dřív kotvy `edge:*` uložených tras) a k sousedům vede jen zemská stezka
 * (building-paths.md – Pravidlo 2). Pořadí stezek, pak cest podle id.
 */
export function villageExits(
  state: Pick<VillageState, 'trails' | 'roads'>,
  landscape: Landscape,
): Pos[] {
  const exits: Pos[] = [];
  const taken = new Set<string>();
  for (const exit of trailExitsOf(state)) {
    exits.push({ x: exit.edge.x, z: exit.edge.z });
    taken.add(`edge:${exit.direction}`);
  }
  const edges = { points: [], halfM: (landscape.size * landscape.cellSizeM) / 2 };
  const roads = [...(state.roads?.roads ?? [])].sort((a, b) => a.id - b.id);
  for (const road of roads) {
    if (road.abandoned || road.points.length < 2) continue;
    for (const end of [road.points[0]!, road.points[road.points.length - 1]!]) {
      const direction = edgeDirectionAt(edges, end.x, end.z);
      if (!direction || taken.has(`edge:${direction}`)) continue;
      taken.add(`edge:${direction}`);
      exits.push({ x: end.x, z: end.z });
    }
  }
  return exits;
}

/**
 * Místa hlídačů správce: na úsečce od branky dvorce `gate` ke každému výstupu (`villageExits`)
 * `ROAD_PATROL.stewardGuardM` od branky; bližší výstup – na něm. Hlídač nemusí stát přesně na cestě
 * – zastaví, koho uvidí (Rozhodnutí plánu 1).
 */
export function stewardGuardSpots(
  state: Pick<VillageState, 'trails' | 'roads'>,
  landscape: Landscape,
  gate: Pos,
): Pos[] {
  return villageExits(state, landscape).map((at) => toward(gate, at, ROAD_PATROL.stewardGuardM));
}

/** Bod `m` metrů od `from` směrem k `to`; bližší `to` – `to`. */
function toward(from: Pos, to: Pos, m: number): Pos {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d <= m) return { x: to.x, z: to.z };
  return { x: from.x + (dx * m) / d, z: from.z + (dz * m) / d };
}
