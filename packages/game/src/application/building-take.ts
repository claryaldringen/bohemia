import { isPeopleGood, isPieceGood, TRADE_GOODS } from '../domain/village/trade/goods';
import type { GridCell } from '../domain/village/people/world-grid';
import type {
  BuildingGoods,
  CaptureRef,
  CraftRaw,
  TradeGood,
  TradeGoods,
} from '../domain/village/types';
import type { JourneyMember, JourneyState } from '../domain/war';
import {
  PIECE_RAW,
  RAW_KEYS,
  stockAtHand,
  sumGoods,
  wholeGoods,
} from '../domain/war/building-access';
import { standingForTrade } from '../domain/war/journey-trade';
import { carriedForTrade, roomForPurchase } from '../domain/war/journey-trade-load';
import { buildingsAtHandOn, type BuildingHandDeps } from './building-hand';
import { mapHostId } from '../domain/war/map-host';

// Odvoz vybavení budov skupinou – ověření místa a pohled (plán Dobývání budov – Úloha 7;
// building-capture.md – Vybavení budovy, Odvézt). `takeSpot` je jedno místo, kde se pozná, zda
// stojící skupina vybraných lidí smí odvážet z vsi `villageId` (příkaz `verifyTake` v `expedition.ts`
// i pohled `partyTakeView`): hlouček stojí, stojí na mapě vsi a její rod je ve válce s rodem výpravy.
// Co a kolik se opravdu odveze, rozhodne až krok výpravy (`takeAtVillage`) nad stavem vsi ke dni.

/** Proč Odvézt nejde (podmnožina `ExpeditionRefusal` – nic z toho nic nezapíše). */
export type TakeSpotRefusal = 'nobody' | 'trade-not-here' | 'not-at-war';

export type TakeSpot =
  | {
      ok: true;
      groupIds: number[];
      cell: GridCell;
      refs: CaptureRef[];
      villageId: string;
    }
  | { ok: false; reason: TakeSpotRefusal };

/**
 * Z vybraných lidí `members` odvážejí stojící hlouček na mapě prvního z nich (jako `takeAtVillage`);
 * `villageId` musí být ves jeho mapy, jejíž rod je ve válce s rodem výpravy. Nikdo z výběru nestojí
 * či ves není na mapě – `trade-not-here`; mír – `not-at-war`.
 */
export async function takeSpot(
  deps: BuildingHandDeps,
  journey: JourneyState,
  members: readonly JourneyMember[],
  villageId: string,
): Promise<TakeSpot> {
  if (members.length === 0) return { ok: false, reason: 'nobody' };
  if (journey.localGrid === true) return { ok: false, reason: 'trade-not-here' };
  const byGroup = new Map(journey.groups.map((g) => [g.id, g]));
  const ready = members.filter((m) => {
    const g = byGroup.get(m.group);
    return g !== undefined && standingForTrade(journey, g);
  });
  const first = ready[0];
  if (first === undefined) return { ok: false, reason: 'trade-not-here' };
  const cell = byGroup.get(first.group)!.cell;
  if (mapHostId(await deps.cells.mapOf(cell)) !== villageId) {
    return { ok: false, reason: 'trade-not-here' };
  }
  const hand = await buildingsAtHandOn(deps, journey, cell, villageId);
  if (!hand.ok)
    return { ok: false, reason: hand.reason === 'not-at-war' ? 'not-at-war' : 'trade-not-here' };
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
  return { ok: true, groupIds, cell: { ...cell }, refs: hand.refs, villageId };
}

/** Množství platné pro druh: konečné, kladné; kusové zboží a suroviny celé. */
function validAmount(piece: boolean, amount: unknown): amount is number {
  return (
    typeof amount === 'number' &&
    Number.isFinite(amount) &&
    amount > 0 &&
    (!piece || Math.abs(amount - Math.round(amount)) <= 1e-9)
  );
}

/**
 * Objednávka Odvézt z klienta bez polí navíc: zboží z `TRADE_GOODS` bez lidí (mince a zlato smí, kusové zboží
 * jen celé) a suroviny dílen (`hroty` a klády celé), kladná konečná množství, aspoň jedno
 * neprázdné; null – cizí druh, špatné množství, nebo ne objekt. Nuly se přeskakují.
 */
export function cleanTake(order: {
  wants: unknown;
  raw?: unknown;
}): { wants: TradeGoods; raw?: CraftRaw } | null {
  const wants: TradeGoods = {};
  if (typeof order.wants !== 'object' || order.wants === null || Array.isArray(order.wants)) {
    return null;
  }
  for (const [key, amount] of Object.entries(order.wants)) {
    if (!TRADE_GOODS.includes(key as TradeGood) || isPeopleGood(key as TradeGood)) return null;
    if (amount === 0) continue;
    if (!validAmount(isPieceGood(key as TradeGood), amount)) return null;
    wants[key as TradeGood] = amount;
  }
  const raw: CraftRaw = {};
  if (order.raw !== undefined) {
    if (typeof order.raw !== 'object' || order.raw === null || Array.isArray(order.raw)) {
      return null;
    }
    for (const [key, amount] of Object.entries(order.raw)) {
      if (!RAW_KEYS.includes(key as keyof CraftRaw)) return null;
      if (amount === 0) continue;
      if (!validAmount(PIECE_RAW.has(key as keyof CraftRaw), amount)) return null;
      raw[key as keyof CraftRaw] = amount;
    }
  }
  if (Object.keys(wants).length + Object.keys(raw).length === 0) return null;
  return { wants, ...(Object.keys(raw).length > 0 ? { raw } : {}) };
}

/** Pohled skupiny na vybavení budov vsi, ze které smí odvážet (`PartyView.take`). */
export interface PartyTakeView {
  /** Domovská ves výpravy skupiny. */
  home: string;
  villageId: string;
  name: string;
  /** Vybavení budov k dispozici (bez už vzatého – `stockAtHand`). */
  atHand: BuildingGoods;
  /** Co skupina nese (`carriedForTrade`). */
  carried: TradeGoods;
  /** Kolik kg ještě skupina unese (`roomForPurchase`). */
  room: number;
}

/**
 * Pohled skupiny `partyId`: stojí na mapě vsi ve válce – vybavení k dispozici (fakta `partiesOnCell`,
 * `taken`), nesené, volné místo; jinak undefined. Ptá se táž `takeSpot` jako příkaz, takže tlačítko
 * a příkaz nikdy nerozhodnou jinak. Jen čtení.
 */
export async function partyTakeView(
  deps: BuildingHandDeps,
  journey: JourneyState,
  partyId: number,
): Promise<PartyTakeView | undefined> {
  const groups = new Map(journey.groups.map((g) => [g.id, g]));
  const members = journey.members.filter(
    (m) =>
      m.status === 'active' && m.captive === undefined && groups.get(m.group)?.party === partyId,
  );
  const first = members.find((m) => {
    const g = groups.get(m.group);
    return g !== undefined && standingForTrade(journey, g);
  });
  if (first === undefined || journey.localGrid === true) return undefined;
  const cell = groups.get(first.group)!.cell;
  const villageId = mapHostId(await deps.cells.mapOf(cell));
  if (villageId === undefined) return undefined;
  const spot = await takeSpot(deps, journey, members, villageId);
  if (!spot.ok) return undefined;
  const host = await deps.villages.find(villageId);
  if (!host) return undefined;
  return {
    home: journey.home.villageId,
    villageId,
    name: host.name,
    atHand: wholeGoods(sumGoods(stockAtHand(journey, villageId, host.state, spot.refs))),
    carried: carriedForTrade(journey, spot.groupIds),
    room: roomForPurchase(journey, spot.groupIds),
  };
}
