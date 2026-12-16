import {
  groupTradeGoods,
  quoteGroupTradeOffer,
  type GroupTradeOrder,
} from '../domain/village/trade/group-trade';
import type { GridCell } from '../domain/village/people/world-grid';
import type { TradeGood, TradeGoods } from '../domain/village/types';
import {
  upgradeJourney,
  type JourneyGroup,
  type JourneyMember,
  type JourneyState,
} from '../domain/war';
import {
  coinsAfterTrades,
  offerAfterTrades,
  standingForTrade,
  tradedByOthers,
} from '../domain/war/journey-trade';
import { carriedForTrade, goodsWeightKg, roomForPurchase } from '../domain/war/journey-trade-load';
import type { GroupTradeReason } from '../domain/war/journey-trade';
import { journeyCells, type JourneyCells } from './campaigns';
import type { HouseRepository } from './houses';
import { findPlayerVillage, type PlayerVillagesDeps } from './player-villages';
import type { WarRepository } from './wars';
import type { VillageRecord } from './villages';
import type { JourneyRepository } from './journeys';
import { partiesOnCell } from './party-presence';
import { mapHostId } from '../domain/war/map-host';

// Obchod skupiny ve vsi – ověření a náhled ceny (groups.md – Obchod skupiny ve vsi; plán
// 2026-12-11-group-trade – Úloha 5, Rozhodnutí plánu 1, 7 a 8; návrh Clauda). `tradeSpot` je jedno
// místo, kde se pozná, zda stojící skupina vybraných lidí obchoduje s vsí `hostId` (příkaz
// `verifyTrade` v `expedition.ts` i náhled `groupTradeQuote`): hlouček stojí a není v boji, stojí na
// mapě vsi `hostId` (jedna ves na mapě) a její rod není ve válce s rodem výpravy. Cenu, mince a nosnost
// rozhodne až krok výpravy – stav vsí jde ke dni; náhled ukazuje uložený stav hostitele a je jen
// čtení (táž funkce cen jako krok – `groupTradeOffer`).

/** Proč Obchod nejde (podmnožina `ExpeditionRefusal` – nic z toho nic nezapíše). */
export type TradeSpotRefusal = 'nobody' | 'engaged' | 'trade-not-here' | 'at-war';

/** Porty ověření místa obchodu. */
export interface TradeSpotDeps {
  villages: { find(villageId: string): Promise<VillageRecord | null> };
  settlements: PlayerVillagesDeps['settlements'];
  houses: Pick<HouseRepository, 'activeOf'>;
  cells: JourneyCells;
  wars: Pick<WarRepository, 'activeBetween'>;
}

export type TradeSpot =
  | { ok: true; groupIds: number[]; cell: GridCell; host: VillageRecord; houseId: string | null }
  | { ok: false; reason: TradeSpotRefusal };

/**
 * Místo obchodu: z vybraných lidí `members` obchodují stojící hlouček na mapě prvního z nich (jako
 * `tradeAtVillage`); `hostId` musí být ves jeho mapy a její rod nesmí být ve válce s rodem výpravy.
 * Ves bez hráče (NPC rod) obchoduje. Nikdo z výběru nestojí – `trade-not-here`, hlouček napadený –
 * `engaged`.
 */
export async function tradeSpot(
  deps: TradeSpotDeps,
  journey: JourneyState,
  members: readonly JourneyMember[],
  hostId: string,
): Promise<TradeSpot> {
  if (members.length === 0) return { ok: false, reason: 'nobody' };
  if (journey.localGrid === true) return { ok: false, reason: 'trade-not-here' };
  const byGroup = new Map<number, JourneyGroup>(journey.groups.map((g) => [g.id, g]));
  const parties = new Map(journey.parties.map((p) => [p.id, p]));
  if (members.some((m) => parties.get(byGroup.get(m.group)?.party ?? -1)?.engaged !== undefined)) {
    return { ok: false, reason: 'engaged' };
  }
  const ready = members.filter((m) => {
    const g = byGroup.get(m.group);
    return g !== undefined && standingForTrade(journey, g);
  });
  const first = ready[0];
  if (first === undefined) return { ok: false, reason: 'trade-not-here' };
  const cell = byGroup.get(first.group)!.cell;
  const map = await journeyCells(deps.cells, journey).mapOf(cell);
  if (mapHostId(map) !== hostId) return { ok: false, reason: 'trade-not-here' };
  const host = await deps.villages.find(hostId);
  if (!host) return { ok: false, reason: 'trade-not-here' };
  const settlement = await deps.settlements.find(host.settlementId);
  const house = settlement ? await deps.houses.activeOf(settlement.ownerId) : null;
  if (house && house.id !== journey.houseId) {
    if ((await deps.wars.activeBetween(journey.houseId, house.id)) !== null) {
      return { ok: false, reason: 'at-war' };
    }
  }
  const groupIds = [
    ...new Set(
      ready
        .filter((m) => {
          const c = byGroup.get(m.group)!.cell;
          return c.x === cell.x && c.y === cell.y;
        })
        .map((m) => m.group),
    ),
  ];
  return { ok: true, groupIds, cell: { ...cell }, host, houseId: house?.id ?? null };
}

/**
 * Objednávka z klienta bez polí navíc: jen zboží skupiny (`groupTradeGoods`), kladná konečná
 * množství; null – cizí zboží, nekonečné či záporné množství, nebo ne objekt. Prázdná je platná
 * (kontrolu celé objednávky dělá `validTradeOrder`).
 */
export function cleanTradeGoods(goods: unknown): TradeGoods | null {
  if (typeof goods !== 'object' || goods === null || Array.isArray(goods)) return null;
  const allowed = new Set<string>(groupTradeGoods());
  const out: TradeGoods = {};
  for (const [key, amount] of Object.entries(goods)) {
    if (!allowed.has(key) || typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
      return null;
    }
    if (amount > 0) out[key as TradeGood] = amount;
  }
  return out;
}

/** Tvar objednávky Obchodu: obě strany čisté, aspoň jedna neprázdná, kladné `maxCoins`≥0, bez téhož zboží na obou stranách. */
export function validTradeOrder(order: {
  give: unknown;
  wants: unknown;
  maxCoins: unknown;
}): { give: TradeGoods; wants: TradeGoods; maxCoins: number } | null {
  const give = cleanTradeGoods(order.give);
  const wants = cleanTradeGoods(order.wants);
  const { maxCoins } = order;
  if (give === null || wants === null) return null;
  if (typeof maxCoins !== 'number' || !Number.isFinite(maxCoins) || maxCoins < 0) return null;
  if (Object.keys(give).length + Object.keys(wants).length === 0) return null;
  return { give, wants, maxCoins };
}

export type GroupTradeQuoteDeps = PlayerVillagesDeps &
  TradeSpotDeps & { journeys: Pick<JourneyRepository, 'activeIn' | 'checkpoint' | 'onCell'> };

/** Náhled Obchodu: ceny, nabídka a poptávka vsi, co skupina nese, mince rodu a volné místo. */
export interface GroupTradeView {
  prices: TradeGoods;
  sells: TradeGoods;
  buys: TradeGoods;
  carried: TradeGoods;
  /** Mince rodu hráče celkem (ve vsích hráče; skupina jich nenese). */
  coins: number;
  /** Mince hostitele k výplatě. */
  hostCoins: number;
  /** Kolik kg ještě skupina unese. */
  room: number;
}

/**
 * Náhled Obchodu stojící skupině `people` výpravy vsi `villageId` u vsi `hostId` – jen čtení, žádný
 * zápis a žádný zámek. Odmítnutí (`refused`) jako `verifyTrade`. Den hostitele je den po jeho
 * uloženém stavu (jako krok výpravy – stav ke konci předchozího dne).
 */
export async function groupTradeQuote(
  deps: GroupTradeQuoteDeps,
  input: { playerId: string; villageId: string; people: number[]; hostId: string },
): Promise<GroupTradeView | { refused: TradeSpotRefusal }> {
  const own = await findPlayerVillage(deps, input);
  if (!own) return { refused: 'nobody' };
  const id = await deps.journeys.activeIn(input.playerId, own.village.id);
  const point = id === null ? null : await deps.journeys.checkpoint(id);
  if (point === null) return { refused: 'nobody' };
  const journey = upgradeJourney(point.state);
  const wanted = new Set(input.people);
  const members = journey.members.filter(
    (m) => m.status === 'active' && m.captive === undefined && wanted.has(m.ref.personId),
  );
  const spot = await tradeSpot(deps, journey, members, input.hostId);
  if (!spot.ok) return { refused: spot.reason };
  // bez obchodů výpravy a jiných výprav u vsi, které vsi ještě nezapsaly (jako krok výpravy –
  // `offerAfterTrades`)
  const others = tradedByOthers(journey, await partiesOnCell(deps, spot.cell, journey.id));
  const offer = offerAfterTrades(
    journey,
    input.hostId,
    spot.host.state,
    spot.host.state.lastDay + 1,
    others,
  );
  let coins = 0;
  for (const settlement of await deps.settlements.listActive(input.playerId)) {
    for (const v of await deps.villages.listBySettlement(settlement.id)) {
      coins += coinsAfterTrades(journey, v.id, v.state, others);
    }
  }
  return {
    prices: offer.prices,
    sells: offer.sells,
    buys: offer.buys,
    carried: carriedForTrade(journey, spot.groupIds),
    coins,
    hostCoins: offer.coins,
    room: roomForPurchase(journey, spot.groupIds),
  };
}

/**
 * Rozdíl v mincích objednávky `order` z náhledu `view` – táž funkce jako krok výpravy
 * (`quoteGroupTradeOffer`), takže dialog ukáže, co server provede (nebo důvod, proč ne): cena
 * a nabídka vsi, mince rodu (`no-coins`) a nosnost skupiny (`no-room` – váha nákupu proti volnému
 * místu a váze prodaného, jako `purchaseFits`). Prázdná objednávka je `bad-order`.
 */
export function previewGroupTrade(
  view: GroupTradeView,
  order: GroupTradeOrder,
): { ok: true; payCoins: number; receiveCoins: number } | { ok: false; reason: GroupTradeReason } {
  const quote = quoteGroupTradeOffer(
    { prices: view.prices, sells: view.sells, buys: view.buys, coins: view.hostCoins },
    order,
    view.carried,
  );
  if (!quote.ok) return quote;
  if (quote.payCoins > view.coins) return { ok: false, reason: 'no-coins' };
  if (goodsWeightKg(order.wants) > view.room + goodsWeightKg(order.give) + 1e-6) {
    return { ok: false, reason: 'no-room' };
  }
  return quote;
}

/** Ves, se kterou smí skupina obchodovat (`PartyView.trade`); nese i náhled toho, co skupina nese. */
export interface PartyTradeView {
  /** Domovská ves výpravy skupiny – kam se web ptá na náhled (`groupTradeQuote`). */
  home: string;
  villageId: string;
  name: string;
  /** Rod vsi (hráč, NPC rod); null – ves bez rodu. */
  houseId: string | null;
  /** Co skupina nese a může prodat (`carriedForTrade`). */
  carried: TradeGoods;
  /** Kolik kg ještě skupina unese (`roomForPurchase`). */
  room: number;
}

/**
 * Pohled skupiny `partyId`: ves, kde smí obchodovat, nebo důvod `at-war` (rod vsi je ve válce –
 * tooltip). Stojí-li skupina na mapě vsi, ptá se táž `tradeSpot` jako příkaz `verifyTrade`, takže
 * tlačítko a příkaz nikdy nerozhodnou jinak; skupina, která nestojí, nestojí u vsi nebo bojuje,
 * nenese nic (tlačítko se neukáže). Jen čtení.
 */
export async function partyTradeView(
  deps: TradeSpotDeps,
  journey: JourneyState,
  partyId: number,
): Promise<{ trade?: PartyTradeView; tradeWhy?: 'at-war' }> {
  const groups = new Map(journey.groups.map((g) => [g.id, g]));
  const members = journey.members.filter(
    (m) =>
      m.status === 'active' && m.captive === undefined && groups.get(m.group)?.party === partyId,
  );
  const first = members.find((m) => {
    const g = groups.get(m.group);
    return g !== undefined && standingForTrade(journey, g);
  });
  if (first === undefined || journey.localGrid === true) return {};
  const cell = groups.get(first.group)!.cell;
  const map = await journeyCells(deps.cells, journey).mapOf(cell);
  const hostId = mapHostId(map);
  if (hostId === undefined) return {};
  const spot = await tradeSpot(deps, journey, members, hostId);
  if (!spot.ok) return spot.reason === 'at-war' ? { tradeWhy: 'at-war' } : {};
  return {
    trade: {
      home: journey.home.villageId,
      villageId: spot.host.id,
      name: spot.host.name,
      houseId: spot.houseId,
      carried: carriedForTrade(journey, spot.groupIds),
      room: roomForPurchase(journey, spot.groupIds),
    },
  };
}
