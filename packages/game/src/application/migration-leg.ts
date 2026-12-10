import {
  directionBetween,
  migrationLegPlan,
  type Direction8,
  type Settlers,
} from '../domain/village';
import type { GridCell } from '../domain/village/people/world-grid';
import { routeCrossings, type RouteMapDeps } from './nearby';
import { isIsolated, type SettlementRepository } from './settlements';
import { settlementCell } from './shipments';
import { recordTravelLegs, type TravelRepository } from './travel-legs';

// Noha stěhování v registru cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo –
// Úloha 7): odchod domácností (`leaveVillage`) i syna správce (`settleStewardDepartures`) zapíše
// cestu od dvorce ke kraji staré mapy, přes mapy mezi (ves syna se může uhnout z řeky o políčko dál
// – `sonCellNear`) až na mapu nové vsi s prázdným oknem – scéna předchozí mapy z ní zná, kam lidé
// odcházejí (`next`), na nové mapě nejsou vidět.

/** Kudy lidé jdou na mapu nové vsi (`migrationRoute`). */
export interface MigrationRoute {
  /** Směr, kterým opustí starou mapu – první krok trasy (od dvorce ke kraji tím směrem). */
  direction: Direction8;
  /** Přejezdy map mezi starou mapou a mapou nové vsi (tisíciny dne); ves vedle – žádné. */
  between: number[];
  /** Mapa nové vsi. */
  to: GridCell;
}

/**
 * Cesta stěhování po mapách `route` (`targetSettlement` – stará mapa, mapy mezi, mapa nové vsi):
 * směr prvního kroku a přejezdy map mezi jako u ostatních cest mezi vsemi (`routeCrossings` – mapa
 * se sídlem podle jeho vsí, jinak typická); ves vedle se na nic neptá.
 */
export async function migrationRoute(
  deps: RouteMapDeps,
  route: readonly GridCell[],
): Promise<MigrationRoute> {
  const [from, first] = route;
  const to = route.at(-1);
  const direction = from && first ? directionBetween(from, first) : null;
  if (!from || !to || direction === null) {
    throw new Error(`Cesta stěhování nevede na sousední mapu: ${JSON.stringify(route)}.`);
  }
  const between = route.length > 2 ? await routeCrossings(deps, { from, to: route.at(-2)! }) : [];
  return { direction, between, to };
}

/**
 * Zapíše nohu stěhování nové vsi `toVillageId` ze staré vsi `homeVillageId` (sídlo
 * `homeSettlementId` – načte se znovu, sídelní sídlo mohlo právě dostat polohu v mřížce): trasa
 * stará mapa → mapa nové vsi `route.to`, vyráží `departedDay`, stará mapa za `milli`
 * (`migrationTravel` směrem `route.direction`), mapy mezi `route.between`. Bez registru, se sídlem
 * v archivu nebo odříznutým rodem nic.
 */
export async function recordMigrationLeg(
  deps: {
    settlements: Pick<SettlementRepository, 'find'>;
    travel?: Pick<TravelRepository, 'record'>;
  },
  input: {
    homeVillageId: string;
    homeSettlementId: string;
    toVillageId: string;
    route: MigrationRoute;
    departedDay: number;
    milli: number;
    settlers: Settlers;
  },
): Promise<void> {
  if (!deps.travel) return;
  const home = await deps.settlements.find(input.homeSettlementId);
  if (!home || isIsolated(home)) return;
  await recordTravelLegs(deps, {
    homeVillageId: input.homeVillageId,
    from: settlementCell(home),
    to: input.route.to,
    plans: [
      migrationLegPlan({
        key: `migration:${input.toVillageId}`,
        departedDay: input.departedDay,
        milli: input.milli,
        between: input.route.between,
        settlers: input.settlers,
      }),
    ],
  });
}
