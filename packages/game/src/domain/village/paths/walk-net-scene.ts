// Síť chůze pro scénu (building-paths.md – pravidlo 7: trasy postav ve scéně se počítají ze sítě
// cest a posledního kusu; paths.md – Jedno rozhodnutí: mapu počítá server, prohlížeč z ní jen
// skládá trasu). Server pošle se změnou otisku směry posledních kusů po buňkách okna mřížky
// chodců (`encodeLegField`), vstupní buňky polí, sadů a vinic a místo pro vodu a lesní místo;
// prohlížeč najde cestu po grafu os týmiž funkcemi jádra (`networkRoute`). Deterministická vrstva.

import type { Landscape, ObstacleLayer } from '../../landscape';
import { villageFordsClosed } from '../disasters/ford-closure';
import type { VillageState } from '../types';
import { LEG_UNREACHABLE, encodeLegField, lastLegOf } from './last-legs';
import { type GridWindow, squareCellsOf } from './network-grid';
import type { PathPoint, PathSquare } from './network-types';
import { pathVillageOf, villageWalkNet, walkKeyOf } from './village';

/**
 * Nejdelší poslední kus, který scéna dostane (m chůze): buňky dál od sítě jdou jako nedosažitelné –
 * postava tam jde po cestách a rovně jako k bodu mimo okno (`legWalker`). Na díl velkého pole se
 * jde přes vstupní buňku pole a dál přes pole, k poli dál než `FIELD_ROAD.minM` od sítě vede cesta
 * (Úloha 10), místa a stavby mají cestu – delší kusy potřebují jen vzdálené skupinky stromů a louky.
 * Bez meze měla data 52–97 kB, s ní 4–21 kB (vsi testovacího světa, 6. 12. 2026; návrh Clauda –
 * jen velikost dat scény, simulace počítá celé kusy).
 */
export const SCENE_LEG_MAX_M = 100;

/** Síť chůze vsi pro scénu (`SceneVillage.walkNet` – pohled vsi). */
export interface WalkNetField {
  /** Otisk mapy chůze (`walkKeyOf`) a povodně – prohlížeč drží poslední, dokud se nezmění. */
  key: string;
  /** Okno mřížky chodců (počátek = střed buňky 0, rozměr, velikost buňky). */
  window: GridWindow;
  /** Směry posledních kusů po buňkách okna (`encodeLegField`). */
  field: string;
  /**
   * Vstupní buňka celku – pole (`field:<id>`), sadu (`orchard:<id>`) a vinice (`vineyard:<id>`):
   * buňka celku s nejkratším posledním kusem (`lastLegOf` – jako vzdálenosti práce).
   */
  entries: [string, number][];
  /** Místo pro vodu a lesní místo (building-paths.md – Rozhodnutí Martina, 5. 12. 2026). */
  places?: { water?: PathPoint; forest?: PathPoint };
}

/** Klíč sítě chůze pro scénu (otisk mapy chůze a povodeň) – levný, bez stavby mřížky. */
export function walkNetFieldKey(state: VillageState, day: number): string {
  const closed = villageFordsClosed(state, day);
  return `${state.walkLayoutKey ?? walkKeyOf(state, day)}${closed ? '|f' : ''}`;
}

/**
 * Síť chůze vsi pro scénu v den `day` (`villageWalkNet` – táž mřížka, mapa posledních kusů a cesty
 * jako vzdálenosti práce): směry posledních kusů do `SCENE_LEG_MAX_M`, vstupní buňky celků a místa.
 * Ves bez obydlí nebo bez živé cesty null (postavy jdou po cestách a rovně – `legWalker`).
 */
export function walkNetFieldOf(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): WalkNetField | null {
  const closed = villageFordsClosed(state, day);
  const village = pathVillageOf(state, day, landscape);
  const net = villageWalkNet(state, day, landscape, obstacles, closed, village);
  if (!net || !net.graph) return null;
  const { grid, map } = net;
  const entries: [string, number][] = [];
  const unit = (key: string, squares: readonly PathSquare[]): void => {
    if (squares.length === 0) return;
    const { inside, edge } = squareCellsOf(grid, squares);
    const leg = lastLegOf(map, net.roads, [...inside, ...edge]);
    if (leg && leg.costM <= SCENE_LEG_MAX_M) entries.push([key, leg.from]);
  };
  for (const f of village.fields) unit(`field:${f.id}`, f.parts);
  for (const o of village.orchards ?? []) unit(`orchard:${o.id}`, o.squares);
  for (const v of village.vineyards ?? []) unit(`vineyard:${v.id}`, v.squares);
  const water = state.places?.find((p) => p.kind === 'water');
  const forest = state.places?.find((p) => p.kind === 'forest');
  return {
    key: walkNetFieldKey(state, day),
    window: {
      width: grid.width,
      height: grid.height,
      originX: grid.originX,
      originZ: grid.originZ,
      cellM: grid.cellM,
    },
    field: encodeLegField({
      toward: Int8Array.from(map.toward, (t, c) =>
        map.cost[c]! > SCENE_LEG_MAX_M ? LEG_UNREACHABLE : t,
      ),
    }),
    entries,
    ...(water || forest
      ? {
          places: {
            ...(water ? { water: { x: water.x, z: water.z } } : {}),
            ...(forest ? { forest: { x: forest.x, z: forest.z } } : {}),
          },
        }
      : {}),
  };
}
