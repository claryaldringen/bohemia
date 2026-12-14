import { createRandom, deriveSeed } from '../landscape/random';
import { grainForTravelKg } from '../vassalage/spare';
import { cloneData } from '../village/core/clone';
import { freeGrainKg, takeGrain } from '../village/fortification/state/refugees';
import { foodNeedOf } from '../village/people/people';
import { sameCell } from '../village/people/world-grid';
import type { VillageState } from '../village/types';
import { MissingData, type TickOut } from './tick-context';
import type { CampaignWorld } from './war-types';
import { eatFromCarts, journeyCarts, moveCarts } from './journey-carts';
import { eatFromBuildings } from './journey-building-food';
import { houseGroupIds } from './journey-inside';
import { edibleLootKg, spendLoot } from './journey-raid';
import { turnHome } from './journey-parties';
import type {
  JourneyCart,
  JourneyGroup,
  JourneyMember,
  JourneyParty,
  JourneyState,
} from './journey-types';
import { homeOf, isCaptive, memberHomeId } from './journey-homes';
import { GROUP, WAR } from './rules-war';
import { mapHostId } from './map-host';

// Jídlo skupiny na cestu (groups.md – body 4, 10, 21–23; plán 2026-12-06-groups – Úloha B1): kdo
// odchází ze vsi, vezme si obilí na `GROUP.foodDays` dní podle potřeby své věkové skupiny, nejvýš
// nosnost muže; nemá-li ves dost, dá, co má (Martin 6. 12. 2026: „Ať ves dá co má“) – každému
// stejný díl jeho potřeby. Na cestě jí každý den ze svého, doma (ve vsi) nejí (`PersonAway.fed`).
// Na mapě domovské vsi si jídlo doplní ze zásob vsi (bod 21 – nejpozději ve vsi na shromaždišti),
// na mapě vsi vlastního rodu, pána nebo vazala s dohodou z jejího obilí nad pojistku (bod 22 – Úloha
// B1b); z cizí vsi jen rabováním (Úloha B4). Kdo vyjí, dezertuje ≈ 5 % denně
// (`WAR.hungerDesertPerDay`), vojvoda nikdy; dezertér jde sám domů a rozkazy hráče neplatí. Kdo
// dojde domů, přinese zbytek jídla zpět do zásob. Člověk bez `foodKg` (výprava vyslaná dřív) jí
// doma jako dřív. Los dezerce je ze seedu výpravy, dne a id člověka – výsledek nezávisí na tom, po
// jakých kouscích taktů se výprava počítá.

/** Odchylka pro součty desetinných kg (jídlo „na den“ z 10 dní nemusí vyjít přesně). */
const EPS = 1e-9;
/** Pojistka počtu dní v `foodDaysLeft` (vůz 800 kg vydrží jednomu člověku ≈ 1 600 dní). */
const MAX_FOOD_DAYS = 100_000;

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
 * (`refillAtHome`) a ve vsích rodu, pána a vazalů (`refillOnRoad`), den jídla (`eatOnRoad`)
 * a dezerce z hladu (`hungerDeserters`, `desert`). `village` je stav domovské vsi téhož dne, `world`
 * svět kroku (cizí vsi a jejich rody). Padlí a skupiny bez živých řeší volající (`afterLosses`).
 * Chybí-li mapa, ves nebo rod vsi, krok zastaví (`MissingData`).
 */
export function roadFoodDay(
  s: JourneyState,
  villages: ReadonlyMap<string, VillageState>,
  world: CampaignWorld,
  out: TickOut,
): void {
  for (const [villageId, village] of villages) refillAtHome(s, villageId, village, out);
  refillOnRoad(s, world, out);
  const hungry = eatOnRoad(s, s.day, eatFromBuildings(s, world, out));
  const gone = hungerDeserters(s, s.day, hungry);
  if (gone.length > 0) desert(s, gone);
}

/**
 * Lidé hloučků na mapě své domovské vsi `villageId` (Úloha B9 – každá ves své lidi) si doplní jídlo na `travelFoodKg` ze zásob vsi (groups.md –
 * bod 22; ves dá, co má – jako při odchodu, návrh Clauda). Ves dostane `journey-food` s odebraným
 * obilím na další den (schránka jako výsledky výpravy); kolik jí zbude, čte krok ze stavu vsi téhož
 * dne – výprava domovské vsi je jedna; výpravy jiných vsí rodu, pána a vazalů si tu berou jen nad
 * pojistku a jejich odběr hlídá ves (`refillOnRoad`, `journey-food` se `spare`).
 */
function refillAtHome(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  out: TickOut,
): void {
  const home = homeOf(s, villageId);
  const atHome = new Set(s.groups.filter((g) => sameCell(g.cell, home.cell)).map((g) => g.id));
  if (atHome.size === 0) return;
  const given = refill(
    // lidé jiné vsi tu berou jako ve vsi rodu po cestě (`refillOnRoad` – Úloha B9)
    s.members.filter(
      (m) => atHome.has(m.group) && memberHomeId(s, m) === villageId && !isCaptive(m),
    ),
    freeGrainKg(village),
    s.day,
  );
  if (given > 0) foodEvent(s, given, out, villageId);
}

/**
 * Doplnění po cestě (groups.md – bod 22; plán 2026-12-06-groups – Úloha B1b): lidé hloučků na mapě
 * cizí vsi vlastního rodu, pána nebo vazala s živou dohodou (rod vsi z `alarmOf` je ve
 * `CampaignWorld.foodHouses`) si doplní jídlo na `travelFoodKg` z jejího obilí nad pojistku
 * (`grainForTravelKg` – jako na prodej a dávky) ze stavu vsi téhož dne; nestačí-li, každý stejný díl.
 * Cizí ves nic (jen rabováním – Úloha B4); svět bez `foodHouses` taky nic. Hloučky výpravy na mapě
 * téže vsi berou spolu. Ves dostane `journey-food` se `spare` na další den – odběr ze zásob dělá až
 * ona a nejvýš nad pojistku, takže dvě výpravy v jednom dni dohromady nevezmou víc, než ves má.
 * Rod vsi se čte jen u vsi, kde někomu jídlo chybí.
 */
function refillOnRoad(s: JourneyState, world: CampaignWorld, out: TickOut): void {
  const houses = world.foodHouses;
  if (!houses || houses.size === 0 || !world.alarmOf) return;
  // lidé, kterým chybí jídlo, podle vsi na mapě jejich hloučku (v pořadí hloučků)
  const byVillage = new Map<string, JourneyMember[]>();
  for (const g of s.groups) {
    // doma (mapa vlastní vsi) bere každý ze své vsi (`refillAtHome`)
    const short = s.members.filter(
      (m) =>
        m.group === g.id &&
        !isCaptive(m) &&
        shortOf(m, s.day) > EPS &&
        !sameCell(g.cell, homeOf(s, m.ref.villageId).cell),
    );
    if (short.length === 0) continue;
    const map = world.landscapeOf(g.cell);
    if (map === null) throw new MissingData([{ ...g.cell }], []);
    const villageId = mapHostId(map);
    if (villageId === undefined) continue;
    const guests = short.filter((m) => memberHomeId(s, m) !== villageId);
    if (guests.length === 0) continue;
    byVillage.set(villageId, [...(byVillage.get(villageId) ?? []), ...guests]);
  }
  for (const [villageId, members] of byVillage) {
    const owner = world.alarmOf(villageId);
    if (owner === null) throw new MissingData([], [villageId]);
    if (owner.houseId === null || !houses.has(owner.houseId)) continue;
    const village = world.villageAt(villageId, s.day);
    if (village === null) {
      if (world.villageGone?.(villageId)) continue;
      throw new MissingData([], [villageId]);
    }
    const given = refill(members, grainForTravelKg(village, s.day), s.day);
    if (given > 0) foodEvent(s, given, out, villageId, true);
  }
}

/** Kolik jídla chybí živému člověku se zásobou do `travelFoodKg` (bez zásoby – 0). */
function shortOf(m: JourneyMember, day: number): number {
  if (m.status !== 'active' || m.foodKg === undefined) return 0;
  return travelFoodKg(m.bornDay, day) - m.foodKg;
}

/**
 * Doplní lidem `members` jídlo na `travelFoodKg` z `availableKg` (mutuje): nestačí-li, každému
 * stejný díl toho, co mu chybí (návrh Clauda – jako při odchodu). Vrací, kolik dali (bez nikoho, komu
 * chybí, nebo bez obilí 0).
 */
function refill(members: readonly JourneyMember[], availableKg: number, day: number): number {
  const short: { m: JourneyMember; kg: number }[] = [];
  let total = 0;
  for (const m of members) {
    const kg = shortOf(m, day);
    if (kg <= EPS) continue;
    short.push({ m, kg });
    total += kg;
  }
  const share = total > 0 ? Math.min(1, availableKg / total) : 0;
  if (share <= 0) return 0;
  let given = 0;
  for (const { m, kg } of short) {
    m.foodKg! += kg * share;
    given += kg * share;
  }
  return given;
}

/**
 * Den jídla na cestě: každý živý člověk se zásobou sní denní potřebu své věkové skupiny
 * (`foodNeedOf`) – bez toho, co už snědl z budov k dispozici (`fed` – `eatFromBuildings`), napřed ze
 * svého, co chybí, z vozů svého hloučku (Úloha B2 – `eatFromCarts`). Vrací id lidí, kterým jídlo dnes nestačilo (hladoví). Zajatec vlastní jídlo nemá (jí z kořisti
 * a vozů hloučku), z vesnic si nebere a hlad ho nevyžene (Úloha 4 plánu
 * 2026-12-08-captives-forest-herds – groups.md, Zajetí, les a dobytek – rozhodnutí plánu 7).
 */
function eatOnRoad(s: JourneyState, day: number, fed: ReadonlyMap<number, number>): Set<number> {
  const hungry = new Set<number>();
  const carts = journeyCarts(s);
  // zajatec uvnitř domu jí ze zásob vsi (host `captive` – Úloha 7), ozbrojený v domě, v kostele
  // a v lese, co nese (Úloha 10; Úloha 4 plánu Dobývání budov)
  const inside = houseGroupIds(s);
  for (const m of s.members) {
    if (m.status !== 'active' || m.foodKg === undefined) continue;
    if (isCaptive(m) && inside.has(m.group)) continue;
    // z budov k dispozici už snědl `fed` (Úloha 6 plánu Dobývání budov) – zbytek potřeby ze svého
    const need = Math.max(0, foodNeedOf(m.bornDay, day) - (fed.get(m.ref.personId) ?? 0));
    const own = Math.min(m.foodKg, need);
    const left = m.foodKg - own;
    m.foodKg = left > EPS ? left : 0;
    if (own + EPS >= need) continue;
    // uloupené jídlo (Úloha B4 – groups.md, bod 4 „rabováním“): napřed vlastní, pak kořist, pak vůz;
    // vosk ze svíček kostela se nejí (plán 2026-12-10-church-attack – Rozhodnutí plánu 10)
    const loot = Math.min(edibleLootKg(s, m.lootKg ?? 0), need - own);
    if (loot > 0) {
      const rest = (m.lootKg ?? 0) - loot;
      if (rest > EPS) m.lootKg = rest;
      else delete m.lootKg;
      spendLoot(s, loot);
    }
    if (own + loot + EPS >= need) continue;
    const mine = carts.filter((c) => c.group === m.group);
    const eaten = mine.length > 0 ? eatFromCarts(mine, need - own - loot) : 0;
    const spoils = mine.length > 0 ? eatCartLoot(s, mine, need - own - loot - eaten) : 0;
    // zajatec hladoví bez následků – nedezertuje (Úloha 4)
    if (own + loot + eaten + spoils + EPS < need && !isCaptive(m)) hungry.add(m.ref.personId);
  }
  return hungry;
}

/**
 * Sní kořist z vozů `carts` (v pořadí) nejvýš `kg` (Úloha B4 – mutuje; vosk ne – `edibleLootKg`);
 * vrací, kolik snědl.
 */
function eatCartLoot(s: JourneyState, carts: readonly JourneyCart[], kg: number): number {
  let eaten = 0;
  for (const c of carts) {
    if (eaten + EPS >= kg) break;
    const take = Math.min(edibleLootKg(s, c.lootKg ?? 0), kg - eaten);
    if (take <= 0) continue;
    const rest = (c.lootKg ?? 0) - take;
    if (rest > EPS) c.lootKg = rest;
    else delete c.lootKg;
    eaten += take;
  }
  spendLoot(s, eaten);
  return eaten;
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
    if (m.status !== 'active' || m.lord || isCaptive(m) || !hungry.has(m.ref.personId)) {
      return false;
    }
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
    // dezertuje celý hlouček – vozy jdou s ním domů (Úloha B2)
    if (!s.members.some((m) => m.group === groupId && m.status === 'active')) {
      moveCarts(s, groupId, group.id);
    }
    turnHome(s, party);
  }
}

/**
 * Na kolik celých dní mají jídlo lidé `members` ve dni `day` (číslo u obilí v panelu skupiny): nejméně
 * ze živých se zásobou – od něj začne hlad. S vozy `carts` (Úloha B2) jedí lidé hloučku vozu z něj,
 * když jim vlastní dojde – počítá se den po dni jako `eatOnRoad`. Nikdo se zásobou (výprava vyslaná
 * dřív) – null.
 */
export function foodDaysLeft(
  members: readonly JourneyMember[],
  day: number,
  carts: readonly JourneyCart[] = [],
): number | null {
  const fed = members.filter(
    (m) => m.status === 'active' && m.foodKg !== undefined && !isCaptive(m),
  );
  if (fed.length === 0) return null;
  const groups = new Set(fed.map((m) => m.group));
  const pool = new Map<number, number>();
  for (const c of carts) {
    if (groups.has(c.group)) pool.set(c.group, (pool.get(c.group) ?? 0) + c.foodKg);
  }
  let days = Infinity;
  for (const m of fed) {
    days = Math.min(days, Math.floor(m.foodKg! / foodNeedOf(m.bornDay, day) + EPS));
  }
  if (pool.size === 0) return days;
  // s vozem: den po dni – každý napřed ze svého, pak z vozu hloučku; hlad = první den, kdy nestačí
  const own = fed.map((m) => m.foodKg!);
  const need = fed.map((m) => foodNeedOf(m.bornDay, day));
  // potřeba je kladná – jídlo dojde; mez jen pojistka proti nekonečné smyčce
  for (let d = 0; d < MAX_FOOD_DAYS; d++) {
    for (let i = 0; i < fed.length; i++) {
      const eat = Math.min(own[i]!, need[i]!);
      own[i] = own[i]! - eat;
      const short = need[i]! - eat;
      if (short <= EPS) continue;
      const g = fed[i]!.group;
      const left = pool.get(g) ?? 0;
      if (left + EPS < short) return d;
      pool.set(g, left - short);
    }
  }
  return MAX_FOOD_DAYS;
}

/**
 * Zbytek jídla lidí `living`, kteří došli domů (`finishGroup`), a obilí na vozech hloučku `cartKg`
 * do zásob domovské vsi hloučku `villageId` (`journey-food` se záporným kg). Bez zbytku nic.
 */
export function bringFoodHome(
  s: JourneyState,
  living: readonly JourneyMember[],
  out: TickOut,
  cartKg = 0,
  villageId: string = s.home.villageId,
): void {
  let kg = cartKg;
  for (const m of living) kg += m.foodKg ?? 0;
  if (kg > EPS) foodEvent(s, -kg, out, villageId);
}

/**
 * Událost `journey-food` vsi `villageId` na další den (`ref` jako ostatní události výpravy); `spare`
 * – ves dá nejvýš obilí nad pojistku (doplnění ve vsi rodu, pána nebo vazala).
 */
function foodEvent(
  s: JourneyState,
  kg: number,
  out: TickOut,
  villageId: string,
  spare = false,
): void {
  out.events.push({
    villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: { kind: 'journey-food', journeyId: s.id, kg, ...(spare ? { spare: true as const } : {}) },
  });
}
