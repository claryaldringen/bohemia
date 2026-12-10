import { TOTAL_GAME_DAYS } from '../domain/calendar';
import type { AwayKind } from '../domain/village/types';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import type { JourneyState, ReinforcementOrigin } from '../domain/war';
import type { Dialog, DialogRepository } from './dialogs';
import type { HouseRepository } from './houses';
import type { JourneyRepository } from './journeys';
import { isIsolated, type SettlementRepository } from './settlements';
import type { StewardshipRepository } from './stewardships';
import { seatOf, summonsBody } from './summons';
import type { VassalageRepository } from './vassalages';
import type { VillageRepository } from './villages';

// Odkud do vsi míří posily (plán 2026-12-10-bridge-defence – Úloha 3, Rozhodnutí plánu 3; groups.md,
// řádek 37 – „svolaní vazalové, pomoc pána“) – hodnota mostu (`bridgeValue`): po mostě posily
// přijdou, vede-li přes něj trasa od jejich políčka. Posily se čekají, když (a) do vsi běží
// Svolání, na které vazal ještě neodpověděl (otevřené, nebo ho nese posel) – přijdou ze sídla
// vazala; (b) poslaní muži služby nebo Ochrany od pána jsou na cestě (`guests-arrive` po dnešku ve
// schránce vsi) – z vsi odesílatele; (c) vazal svolané vede sám (nebo je vede NPC vojvoda ve
// výpravě pána) a jeho hlouček ještě nedošel – z místa hloučku, na mapě vsi i z bodu.

/** Hosté, kteří ves brání – služba na Svolání a Ochrana od pána (robota a uprchlíci ne). */
const DEFENDERS: ReadonlySet<AwayKind> = new Set<AwayKind>(['service', 'protection']);

export interface ReinforcementDeps {
  dialogs: Pick<DialogRepository, 'listFor'>;
  vassalages: Pick<VassalageRepository, 'activeOf'>;
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  villages: VillageRepository;
  settlements: SettlementRepository;
  /** Vsi NPC rodu – sídlo NPC vazala (`seatOf`). */
  stewardships: Pick<StewardshipRepository, 'listByStewardHouse'>;
  journeys: Pick<JourneyRepository, 'activeOfPlayer' | 'checkpoint'>;
}

/**
 * Políčka (a místa na mapě vsi), odkud do vsi `villageId` míří posily (Rozhodnutí plánu 3);
 * pořadí podle políčka (x, y), pak `pos`, stejný původ jednou. Ves bez místa na mapě světa
 * (odříznutá) žádné nečeká.
 */
export async function reinforcementOrigins(
  deps: ReinforcementDeps,
  input: { villageId: string; today: number },
): Promise<ReinforcementOrigin[]> {
  const place = await placeOf(deps, input.villageId);
  if (!place) return [];
  const { cell } = place;
  const origins: ReinforcementOrigin[] = [];
  const owner = await deps.houses.activeOf(place.ownerId);
  const leaders = new Set<string>();
  for (const dialog of owner ? await summonsTo(deps, owner.id, input.villageId) : []) {
    const body = summonsBody(dialog);
    if (dialog.status === 'open' || dialog.status === 'carried') {
      const vassal = await deps.houses.byId(body.vassalHouseId);
      const seat = vassal ? await seatOf(deps, vassal) : null;
      const from = seat ? await cellOf(deps, seat) : null;
      if (from) origins.push({ cell: from });
    } else if (dialog.status === 'answered' && body.lead) {
      // vede je vazal ve své výpravě, NPC vazala NPC vojvoda ve výpravě toho, kdo svolání drží
      leaders.add(dialog.playerId);
    }
  }
  for (const playerId of leaders) {
    for (const id of await deps.journeys.activeOfPlayer(playerId)) {
      const state = (await deps.journeys.checkpoint(id))?.state;
      if (state) origins.push(...ledOrigins(state, cell));
    }
  }
  const coming = await deps.villages.inbox.pending(input.villageId, input.today, TOTAL_GAME_DAYS);
  for (const event of coming) {
    const body = event.body;
    if (body.kind !== 'guests-arrive' || !body.guests.some((g) => DEFENDERS.has(g.kind))) continue;
    const from = await cellOf(deps, body.fromVillageId);
    if (from) origins.push({ cell: from });
  }
  return ordered(origins);
}

/**
 * Svolání do vsi `villageId` od rodu `ownerHouseId` a od jeho vazalů svolaných do téže vsi (svolání
 * vazala vazala – cíl je ves pána, který svolával první), v jakémkoli stavu.
 */
async function summonsTo(
  deps: Pick<ReinforcementDeps, 'dialogs' | 'vassalages'>,
  ownerHouseId: string,
  villageId: string,
): Promise<Dialog[]> {
  const found: Dialog[] = [];
  const lords = [ownerHouseId];
  const seen = new Set(lords);
  for (let lord = lords.shift(); lord !== undefined; lord = lords.shift()) {
    for (const v of await deps.vassalages.activeOf(lord)) {
      if (v.lordHouseId !== lord) continue;
      const to = (await deps.dialogs.listFor(v.id, 'summons')).filter(
        (d) => summonsBody(d).targetVillageId === villageId,
      );
      found.push(...to);
      if (to.length > 0 && !seen.has(v.vassalHouseId)) {
        seen.add(v.vassalHouseId);
        lords.push(v.vassalHouseId);
      }
    }
  }
  return found;
}

/**
 * Hloučky výpravy se svolanými, jejichž služba ještě nezačala (`serviceDays` – nedošli na sraz),
 * které jdou na mapu vsi `cell` – jejich místo, na mapě vsi i bod.
 */
function ledOrigins(state: JourneyState, cell: GridCell): ReinforcementOrigin[] {
  const groups = new Set(
    state.members
      .filter((m) => m.status === 'active' && m.serviceDays !== undefined)
      .map((m) => m.group),
  );
  return state.groups
    .filter((g) => groups.has(g.id) && g.goal !== null && sameCell(g.goal.cell, cell))
    .map((g) =>
      sameCell(g.cell, cell) ? { cell: { ...g.cell }, pos: { ...g.pos } } : { cell: { ...g.cell } },
    );
}

/** Políčko světa vsi a držitel jejího sídla; ves bez místa na mapě světa null. */
async function placeOf(
  deps: Pick<ReinforcementDeps, 'villages' | 'settlements'>,
  villageId: string,
): Promise<{ cell: GridCell; ownerId: string } | null> {
  const village = await deps.villages.find(villageId);
  const settlement = village ? await deps.settlements.find(village.settlementId) : null;
  if (!settlement || isIsolated(settlement) || !settlement.worldCell) return null;
  return {
    cell: { x: settlement.worldCell.x, y: settlement.worldCell.y },
    ownerId: settlement.ownerId,
  };
}

/** Políčko světa vsi; ves bez místa na mapě světa null. */
async function cellOf(
  deps: Pick<ReinforcementDeps, 'villages' | 'settlements'>,
  villageId: string,
): Promise<GridCell | null> {
  return (await placeOf(deps, villageId))?.cell ?? null;
}

/** Seřadí podle políčka (x, y), pak bodu (bez bodu napřed); stejný původ jednou. */
function ordered(origins: readonly ReinforcementOrigin[]): ReinforcementOrigin[] {
  const key = (o: ReinforcementOrigin): string =>
    `${o.cell.x},${o.cell.y}${o.pos ? `@${o.pos.x},${o.pos.z}` : ''}`;
  const unique = new Map(origins.map((o) => [key(o), o]));
  return [...unique.values()].sort(
    (a, b) =>
      a.cell.x - b.cell.x ||
      a.cell.y - b.cell.y ||
      (a.pos ? 1 : 0) - (b.pos ? 1 : 0) ||
      (a.pos && b.pos ? a.pos.x - b.pos.x || a.pos.z - b.pos.z : 0),
  );
}
