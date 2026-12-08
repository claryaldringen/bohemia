import { milliDayAt, realTimeOfMilliDay } from '../domain/calendar';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import type { TradeGoods } from '../domain/village/types';
import type { TravelKind, TravelParty } from '../domain/world/travel-legs';
import { refugeesOnCell } from './caravan-presence';
import { caravansOnCell, type CaravansOnCellDeps } from './caravans-on-cell';
import type { SettlementRepository } from './settlements';
import type { TravelLegRecord, TravelRepository } from './travel-legs';
import type { VillageRepository } from './villages';

// Kdo právě jde mapou (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 8;
// docs/code/scene-village.md – Karavany kupců ve scéně): karavany kupců světa karavan
// (`caravansOnCell`) a nohy registru cest (`TravelRepository.onCell`) na mapě ve skutečném
// okamžiku – jedno API scény. Hodiny světa (jako worker), ne posun času hráče; nic se neukládá.

/** Kdo jde mapou – odkud a kam, kdy na ni vstoupil a kdy z ní odejde (skutečný čas). */
export interface TravellerOnCell {
  /** Klíč karavany (`caravan:<rok>:<i>`) nebo nohy registru (`…:there` / `…:back`). */
  key: string;
  kind: 'caravan' | TravelKind;
  /** Mapa, odkud přichází; null – vychází ze vsi na této mapě (od branky). */
  prev: GridCell | null;
  /** Mapa, kam jde; null – končí ve vsi na této mapě (u branky). */
  next: GridCell | null;
  /** Kdy vstoupil (vstoupí) na mapu – ms skutečného času. */
  enterMs: number;
  /** Kdy z mapy odejde – ms skutečného času. */
  exitMs: number;
  /** Čeká na kraji mapy (brod) a vstoupí v `enterMs`. */
  waiting: boolean;
  /** Karavana – den ve vsi (`CaravanOnCell.stayMs`). */
  stayMs?: number;
  /** Kdo jde (karavana chybí – kreslí se jako dnes). */
  party?: TravelParty;
  /** Ves, ze které cesta vyšla (nohy registru). */
  homeVillageId?: string;
  /** Id výpravy domovské vsi (`TradeExpedition.id`) – vlastní scéna ji kreslí ze stavu. */
  expeditionId?: number;
  /** Noha domů (klíč `…:back`) – panel karavany ukáže, že jdou domů. */
  back?: true;
  /** Karavana – kam jede: ves se zastávkou (`CaravanOnCell.toVillageId`); chybí – ven ze světa. */
  toVillageId?: string;
  /** Jméno domovské vsi nohy (panel karavany – `travellersOnPlayerVillage`). */
  homeName?: string;
  /** Jméno vsi `toVillageId` (panel karavany – `travellersOnPlayerVillage`). */
  toName?: string;
  /** Karavana – co veze (`CaravanOnCell.cargo`; panel karavany). Chybí – nic. */
  cargo?: TradeGoods;
  /**
   * Karavana stojí v boji – přepadla ji skupina výpravy (`CaravanOnCell.held`; plán
   * 2026-12-06-groups – Úloha B14): okamžik pohledu (ms) – čelo stojí tam, kde podle `enterMs`
   * a `exitMs` bylo v tu chvíli. Chybí – jede.
   */
  heldMs?: number;
}

export interface TravellersOnCellDeps extends CaravansOnCellDeps {
  travel: Pick<TravelRepository, 'onCell'>;
}

/**
 * Noha registru na mapě `cell` v čase `t` (tisíciny dne): sousední mapy nohy, okno a čekání u brodu;
 * mapu, kterou noha objíždí (`detour` – mýto hlídky), nebo nohu mimo okno null.
 */
function legTraveller(
  leg: TravelLegRecord,
  cell: GridCell,
  t: number,
  deps: TravellersOnCellDeps,
): TravellerOnCell | null {
  const i = leg.maps.findIndex(
    (m) => sameCell(m.cell, cell) && (m.waitFrom ?? m.enter) <= t && t < m.exit,
  );
  const map = leg.maps[i];
  if (map === undefined || map.detour === true) return null;
  return {
    key: leg.key,
    kind: leg.kind,
    prev: leg.maps[i - 1]?.cell ?? null,
    next: leg.maps[i + 1]?.cell ?? null,
    enterMs: realTimeOfMilliDay(map.enter, deps.world),
    exitMs: realTimeOfMilliDay(map.exit, deps.world),
    waiting: t < map.enter,
    party: { ...leg.party },
    homeVillageId: leg.homeVillageId,
    ...(leg.expeditionId !== undefined ? { expeditionId: leg.expeditionId } : {}),
    ...(leg.key.endsWith(':back') ? { back: true as const } : {}),
  };
}

/**
 * Kdo jde mapou `cell` ve skutečném okamžiku `nowMs` (hodiny světa): karavany kupců
 * (`caravansOnCell`), uprchlí kupci (`refugeesOnCell` – karavana s posádkou jednoho člověka, jde
 * od místa boje či ke vsi – `prev` / `next` null; news.md – Přepadení karavany, bod 1) a za nimi
 * nohy registru cest podle klíče. Mimo běh světa nic.
 */
export async function travellersOnCell(
  deps: TravellersOnCellDeps,
  cell: GridCell,
  nowMs: number,
): Promise<TravellerOnCell[]> {
  if (nowMs < deps.world.startMs || nowMs >= deps.world.endMs) return [];
  const t = milliDayAt(nowMs, deps.world);
  const [caravans, refugees, legs] = await Promise.all([
    caravansOnCell(deps, cell, nowMs),
    refugeesOnCell(deps, cell, t),
    deps.travel.onCell(cell, t),
  ]);
  const out: TravellerOnCell[] = caravans.map(({ held, ...c }) => ({
    ...c,
    kind: 'caravan',
    ...(held ? { heldMs: nowMs } : {}),
  }));
  for (const { key, place, held, people } of refugees) {
    out.push({
      key,
      kind: 'caravan',
      prev: place.prev,
      next: place.next,
      enterMs: realTimeOfMilliDay(place.enter, deps.world),
      exitMs: realTimeOfMilliDay(place.exit, deps.world),
      waiting: false,
      party: { people, carts: 0, cattle: 0, horses: 0 },
      ...(held.length > 0 ? { heldMs: nowMs } : {}),
    });
  }
  for (const leg of [...legs].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))) {
    const traveller = legTraveller(leg, cell, t, deps);
    if (traveller) out.push(traveller);
  }
  return out;
}

export interface TravellersOnVillageDeps extends TravellersOnCellDeps {
  settlements: Pick<SettlementRepository, 'find'>;
  villages: Pick<VillageRepository, 'stampsOfVillages'>;
}

/**
 * Kdo jde mapou vsi hráče (`travellersOnCell`) – jen vlastní ves (jako pohled na ves); cizí,
 * neexistující i ves bez políčka světa (odříznutý rod) = prázdno (nic se neprozradí).
 */
export async function travellersOnPlayerVillage(
  deps: TravellersOnVillageDeps,
  input: { playerId: string; villageId: string; nowMs: number },
): Promise<TravellerOnCell[]> {
  const [stamp] = await deps.villages.stampsOfVillages([input.villageId]);
  const settlement = stamp ? await deps.settlements.find(stamp.settlementId) : null;
  if (!settlement || settlement.ownerId !== input.playerId || !settlement.worldCell) return [];
  const cell: GridCell = { x: settlement.worldCell.x, y: settlement.worldCell.y };
  const list = await travellersOnCell(deps, cell, input.nowMs);
  // jména vsí pro panel karavany (markets.md – Dálkové karavany, Panel karavany) – jedním dotazem
  const ids = [
    ...new Set(
      list
        .flatMap((t) => [t.homeVillageId, t.toVillageId])
        .filter((id): id is string => id !== undefined),
    ),
  ];
  if (ids.length === 0) return list;
  const names = new Map(
    (await deps.villages.stampsOfVillages(ids)).map((s) => [s.id, s.name] as const),
  );
  return list.map((t) => {
    const homeName = t.homeVillageId !== undefined ? names.get(t.homeVillageId) : undefined;
    const toName = t.toVillageId !== undefined ? names.get(t.toVillageId) : undefined;
    return {
      ...t,
      ...(homeName !== undefined ? { homeName } : {}),
      ...(toName !== undefined ? { toName } : {}),
    };
  });
}
