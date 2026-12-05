import { sameCell, type GridCell } from '../../domain/village/people/world-grid';
import type { Pos } from '../../domain/war/march-grid';
import { patrolKey, type PatrolDirection } from '../../domain/war/patrol-types';
import { WAR } from '../../domain/war/rules-war';
import type { PatrolPoint, PatrolRepository } from '../patrols';

/** Registr hlídek v paměti – body ukládá jako JSON (jako jsonb v DB), vrací podle klíče. */
export class InMemoryPatrols implements PatrolRepository {
  /** Body podle klíče (`${journeyId}:${groupId}`) – JSON. */
  readonly rows = new Map<string, string>();

  syncJourney(journeyId: string, points: readonly PatrolPoint[]): Promise<void> {
    for (const [key, row] of this.rows) {
      if ((JSON.parse(row) as PatrolPoint).journeyId === journeyId) this.rows.delete(key);
    }
    for (const p of points) this.rows.set(p.key, JSON.stringify(p));
    return Promise.resolve();
  }

  onCells(cells: readonly GridCell[]): Promise<PatrolPoint[]> {
    return Promise.resolve(this.where((p) => cells.some((c) => sameCell(c, p.cell))));
  }

  ofVillage(villageId: string): Promise<PatrolPoint[]> {
    return Promise.resolve(this.where((p) => p.homeVillageId === villageId));
  }

  byKey(key: string): Promise<PatrolPoint | null> {
    const row = this.rows.get(key);
    return Promise.resolve(row === undefined ? null : (JSON.parse(row) as PatrolPoint));
  }

  private where(keep: (p: PatrolPoint) => boolean): PatrolPoint[] {
    return [...this.rows.keys()]
      .sort()
      .map((key) => JSON.parse(this.rows.get(key)!) as PatrolPoint)
      .filter(keep);
  }
}

/** Dohled přes celou mapu (m) – hlídka testů, které geometrii cesty po mapě neřeší. */
export const WHOLE_MAP_SIGHT_M = 2000;

/**
 * Bod hlídky pro testy: hlouček `groupId` (výchozí 1) výpravy `journeyId` vsi `homeVillageId` na
 * mapě `cell`, oba směry blokuje s poplatkem `feeCoins` (cizí platí, vlastní projdou), cíl směru
 * střed mapy. Bez `pos` stojí uprostřed mapy a dohlédne přes celou mapu (`WHOLE_MAP_SIGHT_M`),
 * s `pos` jako v otevřené krajině (`WAR.sight.openM`).
 */
export function testPatrol(o: {
  journeyId: string;
  homeVillageId: string;
  cell: GridCell;
  feeCoins: number;
  groupId?: number;
  pos?: Pos;
  sightM?: number;
}): PatrolPoint {
  const groupId = o.groupId ?? 1;
  const direction = (): PatrolDirection => ({ blocked: true, feeCoins: o.feeCoins, ownPass: true });
  return {
    key: patrolKey(o.journeyId, groupId),
    journeyId: o.journeyId,
    homeVillageId: o.homeVillageId,
    houseId: `h:${o.homeVillageId}`,
    playerId: `p:${o.homeVillageId}`,
    partyId: 1,
    groupId,
    cell: { x: o.cell.x, y: o.cell.y },
    pos: o.pos ? { x: o.pos.x, z: o.pos.z } : { x: 0, z: 0 },
    sightM: o.sightM ?? (o.pos ? WAR.sight.openM : WHOLE_MAP_SIGHT_M),
    target: { x: 0, z: 0 },
    settings: { inward: direction(), outward: direction() },
  };
}
