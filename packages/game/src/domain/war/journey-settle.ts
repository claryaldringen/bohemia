import { cellDistance } from '../world/placement';
import { villageSeatId } from '../village/people/seat';
import { dwellingResidents } from '../village/people/people';
import type { GridCell } from '../village/people/world-grid';
import { APPOINT_LORD } from '../village/rules/rules-lord';
import { holderStamp } from '../village/people/appoint-lord';
import { DWELLINGS } from '../village/rules';
import { dwellingStands } from '../village/people/household-move';
import type { VillageState } from '../village/types';
import type { NewVillageEvent } from '../village/core/inbox';
import { MissingData, type TickContext, type TickOut } from './tick-context';
import { bringFoodHome } from './journey-food';
import { homeOf, isCaptive } from './journey-homes';
import { carriesPlague } from '../village/disasters/plague-carriers';
import { keepHerd, lootHome, sendLoot, takeMembersLoot } from './journey-raid';
import { houseOccupants, isArmedMember } from './journey-inside';
import { quiversHome } from './journey-quiver';
import type { EnterTarget, JourneyGroup, JourneyMember, JourneyState } from './journey-types';

// Nastěhovat se (village-conquest.md – Odzbrojit a nastěhovat se; plán Dobytí vsi, fáze 1 – Úloha 3):
// neozbrojený člověk výpravy, který stojí u dveří obydlí vsi svého rodu, se tam nastěhuje – z výpravy
// zmizí a vsi, odkud je, jdou události (`moved-in` v téže vsi, jinak `move-out` s dobou cesty).
// Jediný požadavek je místo v obydlí (Martin 13. 12. 2026: „jediný požadavek je, aby v domě bylo
// místo“; „Manželky neřešíme“). Čisté funkce bez I/O, stav mění jen `settleMembers` a `forgetMovedIn`.

/**
 * Ves rodu výpravy na mapě `cell` (`CampaignMap.villageIds`, `alarmOf(v).houseId === s.houseId`);
 * žádná – null. Mapa nebo rod vsi ještě nenačtené – `MissingData`; svět bez `alarmOf` rod nezná.
 */
export function houseVillageOn(s: JourneyState, cell: GridCell, ctx: TickContext): string | null {
  const alarmOf = ctx.world.alarmOf;
  if (alarmOf === undefined) return null;
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  for (const villageId of map.villageIds) {
    const owner = alarmOf.call(ctx.world, villageId);
    if (owner === null) throw new MissingData([], [villageId]);
    if (owner.houseId !== null && owner.houseId === s.houseId) return villageId;
  }
  return null;
}

/** Nastěhovaní z výpravy, které ves obydlí ještě nezapsala (`movedIn` s `village.lastDay < untilDay`). */
export function pendingMovedIn(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  dwellingId: number,
): number {
  let n = 0;
  for (const m of s.movedIn ?? []) {
    if (m.villageId === villageId && m.dwellingId === dwellingId && village.lastDay < m.untilDay) {
      n += m.people;
    }
  }
  return n;
}

/**
 * Volná místa obydlí `dwellingId` vsi `villageId`: `DWELLINGS[type].capacity − dwellingResidents`
 * a nastěhovaní, které ves ještě nezapsala (`JourneyState.movedIn` se `village.lastDay < untilDay`);
 * nejméně 0, obydlí, které nestojí, nemá místo.
 */
export function dwellingRoom(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  dwellingId: number,
): number {
  const dwelling = village.dwellings.find((d) => d.id === dwellingId);
  // opuštěné obydlí (i vyhořelý dvorec) je pro ves totéž co žádné (`dwellingStands`)
  if (dwelling === undefined || !dwellingStands(village, dwellingId)) return 0;
  const taken =
    dwellingResidents(village, dwellingId) + pendingMovedIn(s, villageId, village, dwellingId);
  return Math.max(0, DWELLINGS[dwelling.type].capacity - taken);
}

/**
 * Smí se člen výpravy nastěhovat (Rozhodnutí plánu 1; závěrečná recenze C3, I1)? Jedna odpověď pro
 * krok i ověření příkazu, bez otázky na zbraň (tu zná každý po svém): živý, ne zajatec ani uprchlý
 * zajatec (ten jde napřed domů – `captive-returns`), ne muž rodu, jeho domovská ves `home` je rodu
 * výpravy (`homeHouseId` – svolaný muž vazala ne: jeho rodina a díl zásob vazalovy vsi by přešly
 * k pánovi) a nebydlí v jejím sídle (rodina vojvody – jinak by s ní šel i vojvoda).
 */
export function maySettleIn(
  s: Pick<JourneyState, 'houseId'>,
  m: Pick<JourneyMember, 'status' | 'captive' | 'escapee' | 'line' | 'ref'>,
  home: VillageState,
  homeHouseId: string | null,
): boolean {
  if (!settlerByRole(m)) return false;
  if (homeHouseId === null || homeHouseId !== s.houseId) return false;
  const person = home.people.find((p) => p.id === m.ref.personId);
  return person !== undefined && person.dwellingId !== villageSeatId(home);
}

/** Část `maySettleIn`, která nepotřebuje ves: živý, ne zajatec, uprchlý zajatec ani muž rodu. */
function settlerByRole(m: Pick<JourneyMember, 'status' | 'captive' | 'escapee' | 'line'>): boolean {
  return m.status === 'active' && !isCaptive(m) && m.escapee === undefined && m.line !== true;
}

/** Může se člen výpravy nastěhovat (`maySettleIn`) a je neozbrojený (`isArmedMember`)? */
function mayMoveIn(s: JourneyState, m: JourneyMember, ctx: TickContext): boolean {
  if (!settlerByRole(m) || isArmedMember(s, m, ctx)) return false;
  const home = ctx.world.villageAt(m.ref.villageId, s.day);
  if (home === null) throw new MissingData([], [m.ref.villageId]);
  const alarmOf = ctx.world.alarmOf;
  const owner = alarmOf === undefined ? undefined : alarmOf.call(ctx.world, m.ref.villageId);
  if (owner === null) throw new MissingData([], [m.ref.villageId]);
  return maySettleIn(s, m, home, owner?.houseId ?? null);
}

/** Zapíše do `s.movedIn` jednoho nastěhovaného (stejná ves, obydlí a den se sloučí). */
function writeMoveIn(
  s: JourneyState,
  villageId: string,
  dwellingId: number,
  untilDay: number,
): void {
  const list = (s.movedIn ??= []);
  const same = list.find(
    (m) => m.villageId === villageId && m.dwellingId === dwellingId && m.untilDay === untilDay,
  );
  if (same) same.people += 1;
  else list.push({ villageId, dwellingId, untilDay, people: 1 });
}

/**
 * Neozbrojení hloučku `g` u dveří obydlí `t` vsi rodu se nastěhují (Rozhodnutí plánu 1–3, 6): ves
 * obydlí je ves rodu výpravy na mapě hloučku (`houseVillageOn`), obydlí stojí a je v něm místo
 * (`dwellingRoom`, každý nastěhovaný jedno). Kandidáti jdou v pořadí `s.members`, kdo se nevejde, stojí
 * u dveří. Nastěhovaný z výpravy zmizí (jeho zbylé jídlo jde domů) a vsi člověka jdou události na den
 * výpravy + 1: táž ves `away-ends` a `moved-in`, jiná ves rodu `move-out` s `arrivesDay`
 * (`APPOINT_LORD.daysPerMapStep` za každou mapu vzdálenosti). Co nastěhovaný nese (`takeMembersLoot`),
 * jde s ním: v téže vsi `campaign-return`, do jiné vsi v `move-out` s rodinou. Hlouček bez lidí,
 * dobytka a vozů zmizí; jeho stádo převezme jiný hlouček (`keepHerd`), jinak dojde do vsi obydlí.
 * Vrací nastěhované.
 */
export function settleMembers(
  s: JourneyState,
  g: JourneyGroup,
  t: Extract<EnterTarget, { kind: 'house' }>,
  _tick: number,
  ctx: TickContext,
  out: TickOut,
): JourneyMember[] {
  if (houseVillageOn(s, g.cell, ctx) !== t.villageId) return [];
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  // nastěhovat se jde do každého stojícího obydlí včetně dvorce a dílny, ne do opuštěného
  // (`dwellingStands` – jako ves) ani do kostela (Rozhodnutí plánu 2)
  if (!dwellingStands(village, t.dwellingId)) return [];
  const settled: JourneyMember[] = [];
  const day = s.day + 1;
  const event = (villageId: string, body: NewVillageEvent['body']): void => {
    out.events.push({
      villageId,
      day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body,
    });
  };
  for (const m of s.members.filter((x) => x.group === g.id)) {
    if (!mayMoveIn(s, m, ctx)) continue;
    // lidé výprav uvnitř (`houseOccupants`) zabírají místo stejně jako nastěhovaní
    if (
      dwellingRoom(s, t.villageId, village, t.dwellingId) - houseOccupants(s, t, g.cell, ctx) <=
      0
    ) {
      break;
    }
    const homeId = m.ref.villageId;
    const quivers = quiversHome([m]);
    // co nese, jde s ním (Martin 25. 11. 2026: „Pokud se lidé někam stěhují, berou si úplně vše“):
    // kořist (`lootKg` – díl `lootFood`) a díl šípů a luků z bojišť
    const loot = takeMembersLoot(s, [m], 0);
    if (homeId === t.villageId) {
      event(homeId, {
        kind: 'away-ends',
        refId: s.id,
        untilDay: day,
        personIds: [m.ref.personId],
        ...(quivers ? { quivers } : {}),
      });
      event(homeId, {
        kind: 'moved-in',
        journeyId: s.id,
        personId: m.ref.personId,
        dwellingId: t.dwellingId,
      });
      if (loot !== null) sendLoot(s, homeId, loot, undefined, false, out);
      writeMoveIn(s, t.villageId, t.dwellingId, day);
    } else {
      const arrivesDay =
        day + APPOINT_LORD.daysPerMapStep * cellDistance(homeOf(s, homeId).cell, g.cell);
      const toName = ctx.world.villageNameOf?.(t.villageId) ?? null;
      event(homeId, {
        kind: 'move-out',
        journeyId: s.id,
        personId: m.ref.personId,
        toVillageId: t.villageId,
        ...(toName === null ? {} : { toName }),
        dwellingId: t.dwellingId,
        arrivesDay,
        ...(quivers ? { quivers } : {}),
        // kořist dorazí s rodinou (`MovingHousehold.loot`)
        ...(loot === null ? {} : { loot }),
        // držitel cílové vsi teď – převezme-li ji mezitím jiný, muži rodu nepřijdou jako muži rodu
        ...holderStamp(village),
      });
      // ves obydlí o nich ví až od příjezdu rodiny
      writeMoveIn(s, t.villageId, t.dwellingId, arrivesDay);
    }
    bringFoodHome(s, [m], out, 0, homeId);
    // hned ze stavu – díl šípů z bojišť dalšího nastěhovaného se počítá ze zbylých lidí
    s.members = s.members.filter((x) => x !== m);
    settled.push(m);
  }
  if (settled.length === 0) return settled;
  const left =
    s.members.some((m) => m.group === g.id) ||
    (s.animals ?? []).some((a) => a.group === g.id) ||
    (s.carts ?? []).some((c) => c.group === g.id);
  if (!left) {
    s.groups = s.groups.filter((x) => x !== g);
    // stádo zmizelého hloučku (dobytek, zboží, odvedení, zajatci) převezme jiný hlouček
    // (`keepHerd`); žádný není – dojde do vsi obydlí, u jehož dveří stojí
    if (s.herd?.group === g.id) {
      if (s.groups.length > 0) keepHerd(s);
      else lootHome(s, g, [], 0, carriesPlague(s.plagueUntil, day), out, t.villageId);
    }
  }
  return settled;
}

/** Zapomene `movedIn`, které ves už zná (`villageAt(v, s.day).lastDay ≥ untilDay`) nebo ves zanikla. */
export function forgetMovedIn(s: JourneyState, ctx: TickContext): void {
  if (!s.movedIn) return;
  const rest = s.movedIn.filter((m) => {
    if (ctx.world.villageGone?.(m.villageId) === true) return false;
    const village = ctx.world.villageAt(m.villageId, s.day);
    if (village === null) throw new MissingData([], [m.villageId]);
    return village.lastDay < m.untilDay;
  });
  if (rest.length > 0) s.movedIn = rest;
  else delete s.movedIn;
}
