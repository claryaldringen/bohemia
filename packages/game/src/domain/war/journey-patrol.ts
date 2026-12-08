import { isVillageAsleep, villageGate } from '../village/people/departure';
import type { GridCell } from '../village/people/world-grid';
import { cellKey, gatherMissing, gridOf, MissingData, type TickContext } from './campaign-tick';
import type { JourneyState } from './journey-types';
import { MARCH_FOREST, marchCellAt, type Pos } from './march-grid';
import { patrolBlocks, patrolKey, type JourneyPatrolSpot, type PatrolPoint } from './patrol-types';
import { WAR } from './rules-war';

// Body hlídek výpravy (patrols.md – Pravidla 3 a 4; plán 2026-12-05-patrols – Úloha 2, Rozhodnutí
// plánu 1, 3 a 4): každý stojící hlouček skupiny, která hlídá (`patrolBlocks`) a jejíž hloučky
// všechny stojí (`arrivedTick`), je jeden bod. Bod nese dohled (`WAR.sight` – v hustém lese pod
// hlídkou lesní), cíl směru dovnitř: branku dvorce nejstarší živé vsi mapy (`villageGate` – totéž
// místo, odkud vyjíždí výprava a tažení), na mapě bez živé vsi střed mapy, a osoby hloučku
// (`members` – boj s vojskem, Úloha 12). Skončená výprava
// a výprava místní mřížky rodu (`localGrid` – její políčko není políčkem světa) nehlídají.

/**
 * Stojící hloučky hlídek ve stavu `s`, v pořadí hloučků. Mřížku a vsi čte jako krok (`gridOf`,
 * `villageAt` pro den stavu) – chybí-li, vyhodí `MissingData` se vším, co chybí (`gatherMissing`).
 */
export function journeyPatrolSpots(s: JourneyState, ctx: TickContext): JourneyPatrolSpot[] {
  if (s.phase === 'done' || s.localGrid) return [];
  const parties = new Map(
    s.parties
      .filter((p) => patrolBlocks(p.patrol) && p.phase === 'out' && p.arrivedTick !== null)
      .map((p) => [p.id, p]),
  );
  if (parties.size === 0) return [];
  const active = s.members.filter((m) => m.status === 'active');
  const manned = new Set(active.map((m) => m.group));
  const targets = new Map<string, Pos>();
  const spots: JourneyPatrolSpot[] = [];
  gatherMissing(
    s.groups.filter((g) => g.arrived && parties.has(g.party) && manned.has(g.id)),
    (g) => {
      const party = parties.get(g.party)!;
      const grid = gridOf(g.cell, s.day, ctx);
      const forest = (grid.flags[marchCellAt(grid, g.pos)]! & MARCH_FOREST) !== 0;
      const key = cellKey(g.cell);
      const target = targets.get(key) ?? patrolTarget(g.cell, s.day, ctx);
      targets.set(key, target);
      spots.push({
        partyId: party.id,
        groupId: g.id,
        cell: { x: g.cell.x, y: g.cell.y },
        pos: { x: g.pos.x, z: g.pos.z },
        sightM: forest ? WAR.sight.forestM : WAR.sight.openM,
        target,
        settings: party.patrol!,
        ...(party.bySteward ? { bySteward: true as const } : {}),
        // zajatci nehlídají (Úloha 4 plánu 2026-12-08-captives-forest-herds)
        members: active
          .filter((m) => m.group === g.id && m.captive === undefined)
          .map((m) => m.ref.personId),
      });
    },
  );
  return spots;
}

/**
 * Cíl směru dovnitř na mapě políčka `cell` (Rozhodnutí plánu 4): branka dvorce nejstarší živé vsi
 * (vsi mapy jsou podle založení; vymřelá, opuštěná a zaniklá se přeskočí), bez ní střed mapy.
 */
function patrolTarget(cell: GridCell, day: number, ctx: TickContext): Pos {
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  for (const villageId of map.villageIds) {
    const village = ctx.world.villageAt(villageId, day);
    if (village === null) {
      if (ctx.world.villageGone?.(villageId)) continue;
      throw new MissingData([], [villageId]);
    }
    if (isVillageAsleep(village)) continue;
    return villageGate(village, map.landscape);
  }
  return { x: 0, z: 0 };
}

/** Body registru ze stojících hloučků hlídek výpravy `s` (`patrolKey`, domov, rod a hráč). */
export function patrolPoints(s: JourneyState, spots: readonly JourneyPatrolSpot[]): PatrolPoint[] {
  return spots.map((spot) => ({
    key: patrolKey(s.id, spot.groupId),
    journeyId: s.id,
    homeVillageId: s.home.villageId,
    houseId: s.houseId,
    playerId: s.playerId,
    ...spot,
  }));
}
