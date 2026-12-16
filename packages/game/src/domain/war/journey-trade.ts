import type { VillageEventBody } from '../village/core/inbox';
import { sameCell } from '../village/people/world-grid';
import type { TradeGood, TradeGoods, VillageState } from '../village/types';
import {
  groupTradeOffer,
  quoteGroupTradeOffer,
  type GroupTradeOffer,
  type GroupTradeRefusal,
} from '../village/trade/group-trade';
import { atWarWith } from './building-access';
import { MissingData, type TickContext, type TickOut } from './tick-context';
import { memberHomeId } from './journey-homes';
import { noteErrand } from './journey-return';
import { npcLedRefusal } from './journey-npc';
import { carriedForTrade, loadPurchase, purchaseFits, unloadGoods } from './journey-trade-load';
import type {
  JourneyCommand,
  JourneyGroup,
  JourneyMember,
  JourneyState,
  JourneyTraded,
  PartyPresence,
} from './journey-types';
import { mapHostId } from './map-host';

// Obchod skupiny ve vsi v kroku výpravy (groups.md – Obchod skupiny ve vsi, body 1–5; plán
// 2026-12-11-group-trade – Úloha 3, Rozhodnutí plánu 1, 3, 4, 7, 8 a 12; návrh Clauda). Příkaz
// `trade` provede nejbližší takt nad stavem vsí ke konci předchozího dne (`villageAt(…, s.day)`) –
// deterministicky a bez I/O, takže po kouscích taktů dá totéž co vcelku. Obchoduje stojící hlouček
// (bez rozkazu, boje, lovu, práce s koňmi, ne uvnitř budovy, ne zajatec ani dezertér ani s NPC
// velitelem) na mapě vsi, jejíž rod není ve válce s rodem výpravy. Z vybraných lidí obchodují
// společně všechny stojící hloučky na mapě prvního z nich (mají společnou nosnost). Mince skupina
// nemá: rozdíl, který platí rod, se odečte z vsí rodu (domovská ves hloučku, pak ostatní podle id),
// rozdíl, který platí ves, jde do domovské vsi. Ves rodu, u které se obchoduje, sama sobě neplatí.
// Odmítnutí nic nezmění a hráč dostane upozornění `group-trade-refused` s důvodem.

// Co výprava týž den u vsi sjednala a ves to ještě nezapsala (účinky jdou schránkou až další den),
// odečte další obchod od nabídky vsi a od mincí vsí rodu (`traded` – jako `taken` u Odvézt), takže
// opakovaný obchod nekoupí tytéž zásoby ani neutratí tytéž mince (CR 16. 12. 2026). Ořez při zápisu
// (`group-trade-apply.ts`) zbývá jen pro to, co ves mezitím sama spotřebovala nebo utratila.

/** Technická mez, ne pravidlo: šum plovoucí čárky (jako v `group-trade.ts`). */
const NOISE = 1e-9;

/** Přičte kladná množství `goods` do `into` (mutuje). */
function addGoods(into: TradeGoods, goods: TradeGoods): void {
  for (const [good, amount] of Object.entries(goods) as [TradeGood, number | undefined][]) {
    if (amount !== undefined && amount > 0) into[good] = (into[good] ?? 0) + amount;
  }
}

/**
 * Co výprava `s` u vsi `villageId` sjednala a ves `village` to ještě nezapsala (zápis se dnem
 * > `village.lastDay`): obchody skupin (`traded` – `take` koupené, `give` prodané, `coins` změna
 * mincí vsi), vzaté z budov (`taken` – Odvézt, plenění; vzaté mince ubírají mince vsi) a dnešní
 * mýto domovské vsi (`tollSpent`). `others` – obchody jiných výprav (`tradedByOthers`).
 */
export function pendingTrade(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  others: readonly JourneyTraded[] = [],
): { take: TradeGoods; give: TradeGoods; coins: number } {
  const take: TradeGoods = {};
  const give: TradeGoods = {};
  let coins = 0;
  for (const t of [...(s.traded ?? []), ...others]) {
    if (t.villageId !== villageId || t.day <= village.lastDay) continue;
    addGoods(take, t.take);
    addGoods(give, t.give);
    coins += t.coins;
  }
  for (const t of s.taken ?? []) {
    if (t.villageId !== villageId || t.day <= village.lastDay) continue;
    addGoods(take, t.goods);
    coins -= t.goods.coins ?? 0;
  }
  // dnešní mýto domovské vsi (`toll-spent` jde na dnešek, stav vsi je ke konci včerejška)
  if (villageId === s.home.villageId && s.tollSpent?.day === s.day) coins -= s.tollSpent.coins;
  return { take, give, coins };
}

/**
 * Obchody jiných výprav, jejichž skupiny stojí na téže mapě (`PartyPresence.traded`), které vsi
 * ještě nezapsaly – dvě výpravy tak týž den nekoupí u jedné vsi tytéž zásoby. Každá výprava jednou
 * (fakta jsou po skupinách). Výprava, která mezitím odešla z mapy, ve faktech není – zbude ořez při
 * zápisu (`group-trade-apply.ts`).
 */
export function tradedByOthers(
  s: JourneyState,
  presences: readonly PartyPresence[],
): JourneyTraded[] {
  const seen = new Set([s.id]);
  const out: JourneyTraded[] = [];
  for (const p of presences) {
    if (seen.has(p.journeyId)) continue;
    seen.add(p.journeyId);
    out.push(...(p.traded ?? []));
  }
  return out;
}

/**
 * Nabídka vsi `hostId` (stav `host`) dne `day` (`groupTradeOffer`) bez toho, co výprava `s` u ní
 * týž den už sjednala a ves to ještě nezapsala (`pendingTrade`): koupené ubere z toho, co ves prodá,
 * prodané z toho, co koupí, mince vsi posune o jejich změnu. Krok výpravy i náhled Obchodu.
 */
export function offerAfterTrades(
  s: JourneyState,
  hostId: string,
  host: VillageState,
  day: number,
  others: readonly JourneyTraded[] = [],
): GroupTradeOffer {
  const offer = groupTradeOffer(host, day);
  const pending = pendingTrade(s, hostId, host, others);
  const less = (from: TradeGoods, by: TradeGoods): void => {
    for (const [good, amount] of Object.entries(by) as [TradeGood, number][]) {
      const had = from[good];
      if (had === undefined) continue;
      if (had - amount > NOISE) from[good] = had - amount;
      else delete from[good];
    }
  };
  less(offer.sells, pending.take);
  less(offer.buys, pending.give);
  return { ...offer, coins: Math.max(0, Math.floor(offer.coins + pending.coins)) };
}

/** Mince vsi `villageId` k platbě: celé mince stavu `village` posunuté o nezapsané obchody výpravy. */
export function coinsAfterTrades(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  others: readonly JourneyTraded[] = [],
): number {
  const { coins } = pendingTrade(s, villageId, village, others);
  return Math.max(0, Math.floor((village.coins ?? 0) + coins));
}

/**
 * Zapíše obchod u vsi `villageId` (poslední spočtený den `lastDay`), který ves ještě nezapsala: den
 * zápisu je ten, na který ho schránka vsi přijme (`max(den výpravy, lastDay) + 1`). Mutuje `s`.
 */
function noteTraded(
  s: JourneyState,
  villageId: string,
  lastDay: number,
  change: { take?: TradeGoods; give?: TradeGoods; coins?: number },
): void {
  const day = Math.max(s.day, lastDay) + 1;
  const list = (s.traded ??= []);
  let entry: JourneyTraded | undefined = list.find(
    (t) => t.villageId === villageId && t.day === day,
  );
  if (!entry) {
    entry = { villageId, day, take: {}, give: {}, coins: 0 };
    list.push(entry);
  }
  addGoods(entry.take, change.take ?? {});
  addGoods(entry.give, change.give ?? {});
  entry.coins += change.coins ?? 0;
}

/** Zapomene obchody, které vsi už zapsaly nebo mají zapsat dnes (den zápisu < den výpravy). */
export function forgetTraded(s: JourneyState): void {
  if (!s.traded) return;
  const rest = s.traded.filter((t) => t.day >= s.day);
  if (rest.length > 0) s.traded = rest;
  else delete s.traded;
}

/** Důvod odmítnutí obchodu skupiny (věty pro hráče skládá web). */
export type GroupTradeReason =
  GroupTradeRefusal | 'busy' | 'npc-led' | 'no-host' | 'war' | 'price' | 'no-coins' | 'no-room';

/**
 * Stojí hlouček a smí obchodovat (dorazil na cíl – `arrived`, i když mu cíl `goal` zůstal –, bez
 * vstupu do budovy, útoku a práce s koňmi)?
 */
export function standingForTrade(s: JourneyState, g: JourneyGroup): boolean {
  if ((g.goal !== null && !g.arrived) || g.inside !== undefined || g.entering !== undefined)
    return false;
  const party = s.parties.find((p) => p.id === g.party);
  if (!party || party.phase !== 'out') return false;
  return (
    party.attack === undefined &&
    party.engaged === undefined &&
    party.joining === undefined &&
    !party.hunting &&
    party.horseWork === undefined &&
    !party.deserter &&
    !party.serviceOver &&
    !party.messenger
  );
}

/**
 * Obchod skupiny (příkaz `trade`; `chosen` jsou lidé, kterým rozkaz hráče platí – `chosenMembers`).
 * Mutuje stav výpravy a `out` (události do vsí, upozornění); `MissingData` – svět ještě nenačetl
 * mapu nebo ves (takt čeká).
 */
export function tradeAtVillage(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'trade' }>,
  chosen: readonly JourneyMember[],
  ctx: TickContext,
  out: TickOut,
): void {
  const { world } = ctx;
  const refuse = (reason: GroupTradeReason): void => {
    out.notices.push({
      playerId: s.playerId,
      kind: 'group-trade-refused',
      payload: { journeyId: s.id, hostId: command.hostId, reason },
      gameDay: s.day,
    });
  };
  if (npcLedRefusal(s, 'trade', command.people) !== null) return refuse('npc-led');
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
  const homeId = memberHomeId(s, first);

  const map = world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  const hostId = mapHostId(map);
  if (hostId === undefined || hostId !== command.hostId || !world.alarmOf) return refuse('no-host');
  if (atWarWith(hostId, world)) return refuse('war');
  const host = world.villageAt(hostId, s.day);
  if (host === null) {
    if (world.villageGone?.(hostId)) return refuse('no-host');
    throw new MissingData([], [hostId]);
  }

  const presences = world.partiesOn ? world.partiesOn(cell) : [];
  if (presences === null) throw new MissingData([{ ...cell }], []);
  const others = tradedByOthers(s, presences);
  const quote = quoteGroupTradeOffer(
    offerAfterTrades(s, hostId, host, s.day, others),
    { give: command.give, wants: command.wants },
    carriedForTrade(s, groupIds),
  );
  if (!quote.ok) return refuse(quote.reason);
  if (quote.payCoins > command.maxCoins) return refuse('price');
  if (!purchaseFits(s, groupIds, command.wants, command.give)) return refuse('no-room');

  // platba mincemi rodu: domovská ves hloučku, pak ostatní vsi rodu podle id (bod 3)
  const pays: { villageId: string; coins: number; lastDay: number }[] = [];
  let hostShare = 0;
  if (quote.payCoins > 0) {
    const known = world.houseVillagesOf ? world.houseVillagesOf(homeId) : [homeId];
    if (known === null) throw new MissingData([], [homeId]);
    const ids = [homeId, ...[...known].filter((id) => id !== homeId).sort()];
    let left = quote.payCoins;
    const missing: string[] = [];
    for (const id of ids) {
      const village: VillageState | null = id === hostId ? host : world.villageAt(id, s.day);
      if (village === null) {
        if (!world.villageGone?.(id)) missing.push(id);
        continue;
      }
      const give = Math.min(left, coinsAfterTrades(s, id, village, others));
      if (give <= 0) continue;
      left -= give;
      if (id === hostId) hostShare += give;
      else pays.push({ villageId: id, coins: give, lastDay: village.lastDay });
    }
    if (missing.length > 0) throw new MissingData([], missing);
    if (left > 0) return refuse('no-coins');
  }

  // provedení: zboží ve skupině, pak události do vsí
  unloadGoods(s, groupIds, command.give);
  loadPurchase(s, groupIds, command.wants);
  const push = (villageId: string, body: VillageEventBody): void => {
    out.events.push({
      villageId,
      day: s.day + 1,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body,
    });
  };
  for (const pay of pays) {
    push(pay.villageId, { kind: 'group-trade-paid', journeyId: s.id, coins: pay.coins });
    noteTraded(s, pay.villageId, pay.lastDay, { coins: -pay.coins });
  }
  let hostCoins = quote.payCoins - hostShare;
  if (quote.receiveCoins > 0) {
    // ves platí zboží skupiny; domovská ves, která je zároveň hostitelem, mince jen nechá
    hostCoins = homeId === hostId ? 0 : -quote.receiveCoins;
    if (homeId !== hostId) {
      push(homeId, { kind: 'group-trade-earned', journeyId: s.id, coins: quote.receiveCoins });
      // domovskou ves svět zná (krok výpravy ji čte každý den); nezná-li, den zápisu je zítřek
      const home = world.villageAt(homeId, s.day);
      noteTraded(s, homeId, home?.lastDay ?? s.day, { coins: quote.receiveCoins });
    }
  }
  push(hostId, {
    kind: 'group-trade',
    journeyId: s.id,
    give: command.give,
    take: command.wants,
    coins: hostCoins,
  });
  noteTraded(s, hostId, host.lastDay, {
    take: command.wants,
    give: command.give,
    coins: hostCoins,
  });
  for (const gid of groupIds) {
    const party = byGroup.get(gid)?.party;
    if (party !== undefined) noteErrand(s, party, 'trade');
  }
  out.notices.push({
    playerId: s.playerId,
    kind: 'group-traded',
    payload: {
      journeyId: s.id,
      hostId,
      give: command.give,
      wants: command.wants,
      payCoins: quote.payCoins,
      receiveCoins: quote.receiveCoins,
    },
    gameDay: s.day,
  });
}
