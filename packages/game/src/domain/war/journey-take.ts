import { sameCell } from '../village/people/world-grid';
import { TRADE_GOODS } from '../village/trade/goods';
import type { BuildingGoods, CaptureRef, CraftRaw, TradeGood, TradeGoods } from '../village/types';
import {
  atWarWith,
  buildingsAtHand,
  loadTaken,
  RAW_KEYS,
  sameRef,
  stockAtHand,
  sumGoods,
  takeFromBuildings,
} from './building-access';
import { npcLedRefusal } from './journey-npc';
import { standingForTrade } from './journey-trade';
import type { JourneyCommand, JourneyMember, JourneyState } from './journey-types';
import { MissingData, type TickContext, type TickOut } from './tick-context';
import { mapHostId } from './map-host';

// Odvoz skupinou (plán Dobývání budov – Úloha 7; building-capture.md – Vybavení budovy, Odvézt):
// příkaz `take-goods` naloží stojícím hloučkům na mapě vsi ve válce vybavení budov, které má výprava
// k dispozici (`buildingsAtHand`, `stockAtHand`), bez placení – nejvýš co v budovách je a co hlouček
// unese (`loadTaken`); co se nevejde, zůstane v budově. Ves se o tom dozví `building-taken`
// (`takeFromBuildings`). Společné jádro `takeGoodsHere` používá i výprava pro věci a NPC velitel.

/** Proč se odvoz neprovedl (věty pro hráče skládá web). */
export type TakeReason = 'busy' | 'npc-led' | 'no-host' | 'peace' | 'nothing' | 'no-room';

/** Nic: prázdné vybavení. */
const isEmpty = (g: BuildingGoods): boolean =>
  TRADE_GOODS.every((good) => !((g.goods[good] ?? 0) > 0)) &&
  RAW_KEYS.every((key) => !((g.raw?.[key] ?? 0) > 0));

/** Z `wants` jen to, co je v `have` (nejvýš tolik). */
function within(wants: BuildingGoods, have: BuildingGoods): BuildingGoods {
  const goods: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const amount = Math.min(wants.goods[good] ?? 0, have.goods[good] ?? 0);
    if (amount > 0) goods[good] = amount;
  }
  const raw: CraftRaw = {};
  for (const key of RAW_KEYS) {
    const amount = Math.min(wants.raw?.[key] ?? 0, have.raw?.[key] ?? 0);
    if (amount > 0) raw[key] = amount;
  }
  return { goods, ...(Object.keys(raw).length > 0 ? { raw } : {}) };
}

/**
 * Naloží hloučkům `groupIds` na mapě vsi `villageId` nejvýš `wants` z budov k dispozici (`loadTaken`
 * v pořadí `order`; jen budovy `only`, je-li zadáno) a vsi pošle `building-taken`; vrátí naložené,
 * nebo důvod. Sdílí odvoz skupinou, výprava pro věci a NPC velitel. Mutuje stav a `out`; mapa, ves
 * ani rod vsi ještě nenačtené – `MissingData`.
 */
export function takeGoodsHere(
  s: JourneyState,
  groupIds: readonly number[],
  villageId: string,
  wants: BuildingGoods,
  order: readonly TradeGood[],
  ctx: TickContext,
  out: TickOut,
  only?: readonly CaptureRef[],
): BuildingGoods | TakeReason {
  const { world } = ctx;
  const first = s.groups.find((g) => g.id === groupIds[0]);
  if (first === undefined) return 'busy';
  const cell = first.cell;
  const map = world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  if (mapHostId(map) !== villageId || !world.alarmOf) return 'no-host';
  if (!atWarWith(villageId, world)) return 'peace';
  const village = world.villageAt(villageId, s.day);
  if (village === null) {
    if (world.villageGone?.(villageId)) return 'no-host';
    throw new MissingData([], [villageId]);
  }
  const facts = world.partiesOn === undefined ? [] : world.partiesOn(cell);
  if (facts === null) throw new MissingData([{ ...cell }], []);
  const refs = buildingsAtHand(s, villageId, village, facts);
  // už vzaté (`taken`) se odečítá od všech budov k dispozici v jejich pořadí; teprve pak výběr `only`
  const stock = stockAtHand(s, villageId, village, refs).filter(
    (x) => only === undefined || only.some((o) => sameRef(o, x.ref)),
  );
  const available = within(wants, sumGoods(stock));
  if (isEmpty(available)) return 'nothing';
  // napřed to, co se vejde (`loadTaken` mutuje náklad), pak totéž ubrat z budov
  const loaded = loadTaken(s, groupIds, available, order);
  if (isEmpty(loaded)) return 'no-room';
  takeFromBuildings(s, villageId, stock, loaded, out, undefined, village.lastDay);
  return loaded;
}

/**
 * Příkaz `take-goods`: stojící hloučky vybraných (`standingForTrade`) na mapě prvního z nich, ves
 * mapy = `command.villageId`; upozornění `group-took` (payload `{ journeyId, villageId, goods, raw? }`)
 * nebo `group-take-refused` (`{ journeyId, villageId, reason }`). Mutuje stav a `out`.
 */
export function takeAtVillage(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'take-goods' }>,
  chosen: readonly JourneyMember[],
  ctx: TickContext,
  out: TickOut,
): void {
  const refuse = (reason: TakeReason): void => {
    out.notices.push({
      playerId: s.playerId,
      kind: 'group-take-refused',
      payload: { journeyId: s.id, villageId: command.villageId, reason },
      gameDay: s.day,
    });
  };
  if (npcLedRefusal(s, 'take-goods', command.people) !== null) return refuse('npc-led');
  const byGroup = new Map(s.groups.map((g) => [g.id, g]));
  const ready = chosen.filter((m) => {
    const g = byGroup.get(m.group);
    return g !== undefined && standingForTrade(s, g);
  });
  const first = ready[0];
  if (first === undefined) return refuse('busy');
  const cell = byGroup.get(first.group)!.cell;
  const groupIds = [
    ...new Set(ready.filter((m) => sameCell(byGroup.get(m.group)!.cell, cell)).map((m) => m.group)),
  ];
  const wants: BuildingGoods = {
    goods: command.wants,
    ...(command.raw ? { raw: command.raw } : {}),
  };
  const got = takeGoodsHere(s, groupIds, command.villageId, wants, TRADE_GOODS, ctx, out);
  if (typeof got === 'string') return refuse(got);
  out.notices.push({
    playerId: s.playerId,
    kind: 'group-took',
    payload: {
      journeyId: s.id,
      villageId: command.villageId,
      goods: got.goods,
      ...(got.raw ? { raw: got.raw } : {}),
    },
    gameDay: s.day,
  });
}
