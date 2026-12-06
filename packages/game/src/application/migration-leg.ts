import { migrationLegPlan, neighbourCell, type Direction8, type Settlers } from '../domain/village';
import { isIsolated, type SettlementRepository } from './settlements';
import { settlementCell } from './shipments';
import { recordTravelLegs, type TravelRepository } from './travel-legs';

// Noha stěhování v registru cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo –
// Úloha 7): odchod domácností (`leaveVillage`) i syna správce (`settleStewardDepartures`) zapíše
// cestu od dvorce ke kraji staré mapy; mapa ve směru nese prázdné okno – scéna staré mapy z ní zná,
// kam lidé odcházejí (`next`), na nové mapě nejsou vidět.

/**
 * Zapíše nohu stěhování nové vsi `toVillageId` ze staré vsi `homeVillageId` (sídlo
 * `homeSettlementId` – načte se znovu, sídelní sídlo mohlo právě dostat polohu v mřížce): trasa
 * stará mapa → sousední mapa ve směru `direction`, vyráží `departedDay`, stará mapa za `milli`
 * (`migrationTravel`). Bez registru, se sídlem v archivu nebo odříznutým rodem nic.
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
    direction: Direction8;
    departedDay: number;
    milli: number;
    settlers: Settlers;
  },
): Promise<void> {
  if (!deps.travel) return;
  const home = await deps.settlements.find(input.homeSettlementId);
  if (!home || isIsolated(home)) return;
  const from = settlementCell(home);
  await recordTravelLegs(deps, {
    homeVillageId: input.homeVillageId,
    from,
    to: neighbourCell(from, input.direction),
    plans: [
      migrationLegPlan({
        key: `migration:${input.toVillageId}`,
        departedDay: input.departedDay,
        milli: input.milli,
        settlers: input.settlers,
      }),
    ],
  });
}
