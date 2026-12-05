// Držené cesty (building-paths.md – Pravidlo 3; Martin 5. 12. 2026: „ano“ – „Cesta zůstává,
// dokud stojí stavba, ke které vede. Zanikne-li stavba (stržení, rozpad), začne zarůstat kus,
// který vedl jen k ní“). Cesta ke stojící stavbě, stopa rozestavěné stavby, vylepšovaný úsek
// a zemská stezka jsou připnuté; ostatní cesty se oklešťují od volných konců – co zbude, je držené
// (kmen a úseky mezi křižovatkami drží odbočky, které za nimi vedou ke stavbám). Deterministická
// vrstva (jen přesná aritmetika – soubor hlídá ESLint jako síť pěšin).

import { length2 } from '../../landscape';
import { ROAD_ANCHORS } from '../rules';
import type { Road, RoadPoint, VillageRoads } from '../types';

/** Co držení cest potřebuje znát ze stavu vsi. */
export interface HeldContext {
  /** Klíče hotových stojících staveb (`standingBuildingKeys`). */
  standing: ReadonlySet<string>;
  /** Id stavebních prací ve stavu (`Construction.id`) – rozestavěné stavby drží svou stopu. */
  sites: ReadonlySet<number>;
  /** Vchody hotových staveb (`villageEntrances(…).filter((e) => e.built)`) – starší cesty bez `to`. */
  entrances: readonly RoadPoint[];
  /** Úseky ve vylepšení a zemské stezky (`fixedRoadIds`). */
  fixed: ReadonlySet<number>;
}

/** Klíč konce úseku na cm – rozcestí sdílejí bod (jako `endKey` v roads-form.ts). */
function endKey(p: RoadPoint): string {
  return `${Math.round(p.x * 100)},${Math.round(p.z * 100)}`;
}

/** Konce úseku [začátek, konec]. */
function endsOf(road: Road): [RoadPoint, RoadPoint] {
  return [road.points[0]!, road.points[road.points.length - 1]!];
}

/** Bod do `ROAD_ANCHORS.entranceM` od některého vchodu (paths.md – Vchody). */
function atEntrance(p: RoadPoint, entrances: readonly RoadPoint[]): boolean {
  return entrances.some((e) => length2(e.x - p.x, e.z - p.z) <= ROAD_ANCHORS.entranceM);
}

/**
 * Připnutá cesta: zemská stezka nebo úsek ve vylepšení, stopa rozestavěné stavby (`siteId`),
 * první cesta vsi se stojící stavbou na druhém konci (`from`), cesta ke stojící stavbě (`to`),
 * nebo starší cesta bez `to`, která končí u vchodu hotové stavby.
 */
function pinned(road: Road, ctx: HeldContext): boolean {
  if (ctx.fixed.has(road.id)) return true;
  if (road.siteId !== undefined && ctx.sites.has(road.siteId)) return true;
  if (road.from !== undefined && ctx.standing.has(road.from)) return true;
  if (road.to !== undefined) return ctx.standing.has(road.to);
  return endsOf(road).some((p) => atEntrance(p, ctx.entrances));
}

/**
 * Id držených cest (building-paths.md – Pravidlo 3): graf živých cest (ne opuštěných, aspoň dva
 * body; spojka křižovatek jako cesta) s konci podle bodu na cm. Nepřipnutá cesta, jejíž některý
 * konec nesdílí žádná jiná zbývající cesta (volný konec), se vyřadí – opakovaně, dokud se něco
 * mění (okleštění jde řetězem). Okruhy mezi křižovatkami volný konec nemají a zůstávají. Nic
 * nemění.
 */
export function heldRoadIds(roads: VillageRoads, ctx: HeldContext): Set<number> {
  const live = roads.roads.filter((r) => !r.abandoned && r.points.length >= 2);
  // kolik konců zbývajících cest leží v bodě
  const degree = new Map<string, number>();
  const keys = live.map((road): [string, string] => {
    const [a, b] = endsOf(road);
    return [endKey(a), endKey(b)];
  });
  for (const [a, b] of keys) {
    degree.set(a, (degree.get(a) ?? 0) + 1);
    degree.set(b, (degree.get(b) ?? 0) + 1);
  }
  const fixed = live.map((road) => pinned(road, ctx));
  const kept = live.map(() => true);
  // volný konec: v bodě nekončí žádná jiná cesta (okruh přes jeden bod má v bodě oba své konce)
  const free = (i: number): boolean => {
    const [a, b] = keys[i]!;
    if (a === b) return degree.get(a)! <= 2;
    return degree.get(a)! <= 1 || degree.get(b)! <= 1;
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < live.length; i++) {
      if (!kept[i] || fixed[i] || !free(i)) continue;
      kept[i] = false;
      changed = true;
      const [a, b] = keys[i]!;
      degree.set(a, degree.get(a)! - 1);
      degree.set(b, degree.get(b)! - 1);
    }
  }
  return new Set(live.flatMap((road, i) => (kept[i] ? [road.id] : [])));
}
