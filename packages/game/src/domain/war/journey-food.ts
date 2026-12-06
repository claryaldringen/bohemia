import { createRandom, deriveSeed } from '../landscape/random';
import { cloneData } from '../village/core/clone';
import { freeGrainKg, takeGrain } from '../village/fortification/state/refugees';
import { foodNeedOf } from '../village/people/people';
import { sameCell } from '../village/people/world-grid';
import type { VillageState } from '../village/types';
import type { TickOut } from './campaign-tick';
import { turnHome } from './journey-parties';
import type { JourneyGroup, JourneyMember, JourneyParty, JourneyState } from './journey-types';
import { GROUP, WAR } from './rules-war';

// Jídlo skupiny na cestu (groups.md – body 4, 10, 21–23; plán 2026-12-06-groups – Úloha B1): kdo
// odchází ze vsi, vezme si obilí na `GROUP.foodDays` dní podle potřeby své věkové skupiny, nejvýš
// nosnost muže; nemá-li ves dost, dá, co má (Martin 6. 12. 2026: „Ať ves dá co má“) – každému
// stejný díl jeho potřeby. Na cestě jí každý den ze svého, doma (ve vsi) nejí (`PersonAway.fed`).
// Na mapě domovské vsi si jídlo doplní ze zásob vsi (bod 22 – nejpozději ve vsi na shromaždišti;
// ostatní vsi rodu, pána a vazalů – Úloha B1b). Kdo vyjí, dezertuje ≈ 5 % denně
// (`WAR.hungerDesertPerDay`), vojvoda nikdy; dezertér jde sám domů a rozkazy hráče neplatí. Kdo
// dojde domů, přinese zbytek jídla zpět do zásob. Člověk bez `foodKg` (výprava vyslaná dřív) jí
// doma jako dřív. Los dezerce je ze seedu výpravy, dne a id člověka – výsledek nezávisí na tom, po
// jakých kouscích taktů se výprava počítá.

/** Odchylka pro součty desetinných kg (jídlo „na den“ z 10 dní nemusí vyjít přesně). */
const EPS = 1e-9;

/**
 * Jídlo na cestu (kg obilí) pro člověka narozeného `bornDay` (chybí – dospělý) ve dni `day`:
 * `GROUP.foodDays` dní jeho denní potřeby (`foodNeedOf`), nejvýš `WAR.carryKg.man`.
 */
export function travelFoodKg(bornDay: number | undefined, day: number): number {
  return Math.min(GROUP.foodDays * foodNeedOf(bornDay, day), WAR.carryKg.man);
}

/**
 * Lidé `ids` vsi `state` si ve dni `day` vezmou jídlo na cestu (mutuje – zámek vsi drží volající):
 * každý `travelFoodKg`; nestačí-li volné obilí (`freeGrainKg` – bez osiva a zapečetěných jam), každý
 * stejný díl své potřeby (groups.md – bod 21). Vrací kg podle id člověka (kdo ve vsi není, chybí).
 */
export function takeTravelFood(
  state: VillageState,
  ids: readonly number[],
  day: number,
): Map<number, number> {
  const want = new Map<number, number>();
  let total = 0;
  for (const id of ids) {
    const person = state.people.find((p) => p.id === id);
    if (!person) continue;
    const kg = travelFoodKg(person.bornDay, day);
    want.set(id, kg);
    total += kg;
  }
  const share = total > 0 ? Math.min(1, freeGrainKg(state) / total) : 0;
  const out = new Map<number, number>();
  let taken = 0;
  for (const [id, kg] of want) {
    out.set(id, kg * share);
    taken += kg * share;
  }
  takeGrain(state, taken);
  return out;
}

/**
 * Jídlo na začátku dne `s.day` (`homeDay`, po kontrole lidí doma): doplnění na mapě domovské vsi
 * (`refillAtHome`), den jídla (`eatOnRoad`) a dezerce z hladu (`hungerDeserters`, `desert`).
 * `village` je stav domovské vsi téhož dne. Padlí a skupiny bez živých řeší volající (`afterLosses`).
 */
export function roadFoodDay(s: JourneyState, village: VillageState, out: TickOut): void {
  refillAtHome(s, village, out);
  const hungry = eatOnRoad(s, s.day);
  const gone = hungerDeserters(s, s.day, hungry);
  if (gone.length > 0) desert(s, gone);
}

/**
 * Lidé hloučků na mapě domovské vsi si doplní jídlo na `travelFoodKg` ze zásob vsi (groups.md –
 * bod 22; ves dá, co má – jako při odchodu, návrh Clauda). Ves dostane `journey-food` s odebraným
 * obilím na další den (schránka jako výsledky výpravy); kolik jí zbude, čte krok ze stavu vsi téhož
 * dne – výprava domovské vsi je jedna, nikdo jiný si ve stejném dni z jejích zásob nebere.
 */
function refillAtHome(s: JourneyState, village: VillageState, out: TickOut): void {
  const atHome = new Set(s.groups.filter((g) => sameCell(g.cell, s.home.cell)).map((g) => g.id));
  if (atHome.size === 0) return;
  const short: { m: JourneyMember; kg: number }[] = [];
  let total = 0;
  for (const m of s.members) {
    if (m.status !== 'active' || m.foodKg === undefined || !atHome.has(m.group)) continue;
    const kg = travelFoodKg(m.bornDay, s.day) - m.foodKg;
    if (kg <= EPS) continue;
    short.push({ m, kg });
    total += kg;
  }
  const share = total > 0 ? Math.min(1, freeGrainKg(village) / total) : 0;
  if (share <= 0) return;
  let given = 0;
  for (const { m, kg } of short) {
    m.foodKg! += kg * share;
    given += kg * share;
  }
  foodEvent(s, given, out);
}

/**
 * Den jídla na cestě: každý živý člověk se zásobou sní denní potřebu své věkové skupiny
 * (`foodNeedOf`), nejvýš co má. Vrací id lidí, kterým jídlo dnes nestačilo (hladoví).
 */
function eatOnRoad(s: JourneyState, day: number): Set<number> {
  const hungry = new Set<number>();
  for (const m of s.members) {
    if (m.status !== 'active' || m.foodKg === undefined) continue;
    const need = foodNeedOf(m.bornDay, day);
    if (m.foodKg + EPS < need) hungry.add(m.ref.personId);
    const left = m.foodKg - need;
    m.foodKg = left > EPS ? left : 0;
  }
  return hungry;
}

/**
 * Kdo dnes (den `day`) dezertuje z hladu (groups.md – bod 4): hladoví (`hungry`) kromě vojvody,
 * každý s šancí `WAR.hungerDesertPerDay` – los ze seedu výpravy, dne a id člověka. Nedezertuje,
 * kdo už jde domů jako dezertér, je v boji (útočící skupina s bojem, napadená, přidává se k boji)
 * nebo útočí na zvíře – boj i lov drží jeho místo (návrh Clauda). Stav nemění.
 */
export function hungerDeserters(
  s: JourneyState,
  day: number,
  hungry: ReadonlySet<number>,
): JourneyMember[] {
  if (hungry.size === 0) return [];
  const inFight = new Set((s.fights ?? []).flatMap((f) => f.parties));
  const held = new Set(
    s.parties
      .filter(
        (p) =>
          p.deserter ||
          p.hunting ||
          p.engaged !== undefined ||
          p.joining !== undefined ||
          inFight.has(p.id),
      )
      .map((p) => p.id),
  );
  const partyOf = new Map(s.groups.map((g) => [g.id, g.party]));
  return s.members.filter((m) => {
    if (m.status !== 'active' || m.lord || !hungry.has(m.ref.personId)) return false;
    if (held.has(partyOf.get(m.group)!)) return false;
    const seed = deriveSeed(s.seed, `hunger:${day}:${m.ref.personId}`);
    return createRandom(seed).next() < WAR.hungerDesertPerDay;
  });
}

/**
 * Dezertéři `gone` odejdou (mutuje): z každého hloučku spolu v novém hloučku na stejném místě a nové
 * skupině `deserter`, která jde hned domů (`turnHome`). Zbytek hloučku jde dál; hlouček bez živých
 * uklidí volající (`afterLosses`).
 */
function desert(s: JourneyState, gone: readonly JourneyMember[]): void {
  const byGroup = new Map<number, JourneyMember[]>();
  for (const m of gone) byGroup.set(m.group, [...(byGroup.get(m.group) ?? []), m]);
  for (const [groupId, people] of byGroup) {
    const from = s.groups.find((g) => g.id === groupId)!;
    const party: JourneyParty = {
      id: s.nextId++,
      phase: 'returning',
      arrivedTick: null,
      deserter: true,
    };
    const group: JourneyGroup = { ...cloneData(from), id: s.nextId++, party: party.id };
    s.parties.push(party);
    s.groups.push(group);
    for (const m of people) m.group = group.id;
    turnHome(s, party);
  }
}

/**
 * Na kolik celých dní mají jídlo lidé `members` ve dni `day` (číslo u obilí v panelu skupiny): nejméně
 * ze živých se zásobou – od něj začne hlad. Nikdo se zásobou (výprava vyslaná dřív) – null.
 */
export function foodDaysLeft(members: readonly JourneyMember[], day: number): number | null {
  let days: number | null = null;
  for (const m of members) {
    if (m.status !== 'active' || m.foodKg === undefined) continue;
    const left = Math.floor(m.foodKg / foodNeedOf(m.bornDay, day) + EPS);
    days = days === null ? left : Math.min(days, left);
  }
  return days;
}

/**
 * Zbytek jídla lidí `living`, kteří došli domů (`finishGroup`), do zásob domovské vsi
 * (`journey-food` se záporným kg). Bez zbytku nic.
 */
export function bringFoodHome(
  s: JourneyState,
  living: readonly JourneyMember[],
  out: TickOut,
): void {
  let kg = 0;
  for (const m of living) kg += m.foodKg ?? 0;
  if (kg > EPS) foodEvent(s, -kg, out);
}

/** Událost `journey-food` domovské vsi na další den (`ref` jako ostatní události výpravy). */
function foodEvent(s: JourneyState, kg: number, out: TickOut): void {
  out.events.push({
    villageId: s.home.villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: { kind: 'journey-food', journeyId: s.id, kg },
  });
}
