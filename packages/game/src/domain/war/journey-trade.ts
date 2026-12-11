import type { VillageEventBody } from '../village/core/inbox';
import { sameCell } from '../village/people/world-grid';
import type { VillageState } from '../village/types';
import { quoteGroupTrade, type GroupTradeRefusal } from '../village/trade/group-trade';
import { MissingData, type TickContext, type TickOut } from './campaign-tick';
import { memberHomeId } from './journey-homes';
import { noteErrand } from './journey-return';
import { npcLedRefusal } from './journey-npc';
import { carriedForTrade, loadPurchase, purchaseFits, unloadGoods } from './journey-trade-load';
import type { JourneyCommand, JourneyGroup, JourneyMember, JourneyState } from './journey-types';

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
  const hostId = map.villageIds[0];
  if (hostId === undefined || hostId !== command.hostId || !world.alarmOf) return refuse('no-host');
  const owner = world.alarmOf(hostId);
  if (owner === null) throw new MissingData([], [hostId]);
  if (owner.houseId !== null && world.enemyHouses?.has(owner.houseId)) return refuse('war');
  const host = world.villageAt(hostId, s.day);
  if (host === null) {
    if (world.villageGone?.(hostId)) return refuse('no-host');
    throw new MissingData([], [hostId]);
  }

  const quote = quoteGroupTrade(
    host,
    s.day,
    { give: command.give, wants: command.wants },
    carriedForTrade(s, groupIds),
  );
  if (!quote.ok) return refuse(quote.reason);
  if (quote.payCoins > command.maxCoins) return refuse('price');
  if (!purchaseFits(s, groupIds, command.wants, command.give)) return refuse('no-room');

  // platba mincemi rodu: domovská ves hloučku, pak ostatní vsi rodu podle id (bod 3)
  const pays: { villageId: string; coins: number }[] = [];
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
      const give = Math.min(left, Math.max(0, Math.floor(village.coins ?? 0)));
      if (give <= 0) continue;
      left -= give;
      if (id === hostId) hostShare += give;
      else pays.push({ villageId: id, coins: give });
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
  }
  let hostCoins = quote.payCoins - hostShare;
  if (quote.receiveCoins > 0) {
    // ves platí zboží skupiny; domovská ves, která je zároveň hostitelem, mince jen nechá
    hostCoins = homeId === hostId ? 0 : -quote.receiveCoins;
    if (homeId !== hostId) {
      push(homeId, { kind: 'group-trade-earned', journeyId: s.id, coins: quote.receiveCoins });
    }
  }
  push(hostId, {
    kind: 'group-trade',
    journeyId: s.id,
    give: command.give,
    take: command.wants,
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
