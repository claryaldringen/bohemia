import { ARROWHEAD, CARTS, TRADE_GOOD_VALUES } from '../village/rules';
import type { CraftRaw, TradeGood, TradeGoods } from '../village/types';
import { groupTradeGoods } from '../village/trade/group-trade';
import { journeyCarts } from './journey-carts';
import { loadGoods, plunderersIn } from './journey-plunder';
import { roomOf } from './journey-raid';
import type { JourneyCart, JourneyMember, JourneyState, LootFood } from './journey-types';

// Co skupina při obchodu ve vsi nese a kolik toho unese (groups.md – Obchod skupiny ve vsi, bod 4;
// plán 2026-12-11-group-trade – Úloha 3, Rozhodnutí plánu 2 a 9; návrh Clauda). Nosnost je táž jako
// u kořisti nájezdu: lidé hloučků `WAR.carryKg.man` bez jídla a kořisti, kterou nesou (`roomOf`),
// vozy `CARTS.loadKg` bez jídla a kořisti na nich. Zboží jde do tří míst: jídlo lidí (`foodKg`),
// kořist (`lootFood` + `lootKg` lidí a vozů – jídlo, víno a vosk) a náklad stáda (`JourneyHerd.goods`
// – ostatní zboží; váží v nosnosti, jako by ho nesli lidé, a odečítá se od volného místa). Prodává
// se napřed z kořisti, pak z nákladu a obilí z jídla na cestu až naposled. Mince, lidé, dobytek
// a vozy se neobchodují. Mutuje jen stav výpravy, žádné I/O.

const EPS = 1e-9;

/** Zboží skupiny, které jde do skladby kořisti `lootFood`, a její klíč. */
export const LOOT_KEY: Partial<Record<TradeGood, keyof LootFood>> = {
  grain: 'grainKg',
  legumes: 'legumesKg',
  meat: 'meatKg',
  cheese: 'cheeseKg',
  wine: 'wineL',
  wax: 'waxKg',
};

/** Zboží obchodu skupiny (pořadí `TRADE_GOODS`). */
const GOODS: readonly TradeGood[] = groupTradeGoods();

/** Hmotnost množství `amount` zboží `good` (kg). */
const weightOf = (good: TradeGood, amount: number): number =>
  amount * TRADE_GOOD_VALUES[good].carryKg;

/**
 * Hmotnost suroviny `key` za jednotku (kg): hlína, ruda a houba v kg, hrot `ARROWHEAD.ironG` / 1000,
 * kláda `TRADE_GOOD_VALUES.logs.carryKg` (plán Dobývání budov, Rozhodnutí plánu 5).
 */
export const RAW_UNIT_KG: Readonly<Record<keyof CraftRaw, number>> = {
  clayKg: 1,
  oreKg: 1,
  bloomKg: 1,
  arrowheads: ARROWHEAD.ironG / 1000,
  timber: TRADE_GOOD_VALUES.logs.carryKg,
};

/** Hmotnost surovin `raw` (kg). */
export function rawWeightKg(raw: CraftRaw | undefined): number {
  let kg = 0;
  if (raw) {
    for (const key of Object.keys(RAW_UNIT_KG) as (keyof CraftRaw)[]) {
      kg += (raw[key] ?? 0) * RAW_UNIT_KG[key];
    }
  }
  return kg;
}

/** Vozy hloučků `groups`. */
function cartsOf(s: JourneyState, groups: ReadonlySet<number>): JourneyCart[] {
  return journeyCarts(s).filter((c) => groups.has(c.group));
}

/** Náklad stáda patří hloučkům `groups`? (stádo je jedno na výpravu – `JourneyState.herd`). */
function herdGoods(s: JourneyState, groups: ReadonlySet<number>): TradeGoods | null {
  return s.herd?.goods && groups.has(s.herd.group) ? s.herd.goods : null;
}

/** Součet kg kořisti, kterou nesou lidé a vozy hloučků `groups`. */
function carriedLootKg(s: JourneyState, groups: ReadonlySet<number>): number {
  let kg = 0;
  for (const m of plunderersIn(s, [...groups])) kg += m.lootKg ?? 0;
  for (const c of cartsOf(s, groups)) kg += c.lootKg ?? 0;
  return kg;
}

/** Součet skladby `lootFood` (kg, víno l počítané jako kg). */
function mixKg(mix: LootFood): number {
  return (
    (mix.grainKg ?? 0) +
    (mix.legumesKg ?? 0) +
    (mix.meatKg ?? 0) +
    (mix.cheeseKg ?? 0) +
    (mix.wineL ?? 0) +
    (mix.waxKg ?? 0)
  );
}

/**
 * Podíl skladby `lootFood`, který nesou hloučky `groups` (skladba je jedna na celou výpravu, kořist
 * ale nesou lidé a vozy konkrétních hloučků): 1, nesou-li všechno.
 */
function lootShare(s: JourneyState, groups: ReadonlySet<number>): number {
  const mix = s.lootFood;
  if (!mix) return 0;
  const total = mixKg(mix);
  if (total <= EPS) return 0;
  return Math.min(1, carriedLootKg(s, groups) / total);
}

/**
 * Co hloučky `groups` mohou prodat: kořist (`lootFood` v podílu, který nesou), náklad stáda
 * (`JourneyHerd.goods` – jen zboží obchodu, bez lidí, dobytka, vozů, mincí a zlata) a jídlo na cestu
 * (`foodKg` živých lidí hloučků jako obilí – Rozhodnutí plánu 2). Stav nemění.
 */
export function carriedForTrade(s: JourneyState, groupIds: readonly number[]): TradeGoods {
  const groups = new Set(groupIds);
  const out: TradeGoods = {};
  const add = (good: TradeGood, amount: number): void => {
    if (amount > EPS) out[good] = (out[good] ?? 0) + amount;
  };
  const share = lootShare(s, groups);
  for (const good of GOODS) {
    const key = LOOT_KEY[good];
    if (key !== undefined && s.lootFood) add(good, (s.lootFood[key] ?? 0) * share);
  }
  const cargo = herdGoods(s, groups);
  if (cargo) for (const good of GOODS) add(good, cargo[good] ?? 0);
  for (const m of s.members) {
    if (m.status === 'active' && groups.has(m.group)) add('grain', m.foodKg ?? 0);
  }
  return out;
}

/**
 * Kolik kg ještě hloučky `groups` unesou: volné místo lidí (`roomOf` – plenitelé) a vozů, bez
 * hmotnosti nákladu stáda (zboží obchodu v `JourneyHerd.goods` a suroviny v `JourneyHerd.raw` nesou
 * nosnost jako kořist).
 */
export function roomForPurchase(s: JourneyState, groupIds: readonly number[]): number {
  const groups = new Set(groupIds);
  let kg = 0;
  for (const m of plunderersIn(s, groupIds)) kg += roomOf(m);
  for (const c of cartsOf(s, groups)) {
    kg += Math.max(0, CARTS.loadKg[c.kind] - c.foodKg - (c.lootKg ?? 0));
  }
  const cargo = herdGoods(s, groups);
  if (cargo) for (const good of GOODS) kg -= weightOf(good, cargo[good] ?? 0);
  if (s.herd && groups.has(s.herd.group)) kg -= rawWeightKg(s.herd.raw);
  return Math.max(0, kg);
}

/** Hmotnost zboží `goods` a surovin `raw` (kg). */
export function goodsWeightKg(goods: TradeGoods, raw?: CraftRaw): number {
  let kg = rawWeightKg(raw);
  for (const good of GOODS) kg += weightOf(good, goods[good] ?? 0);
  return kg;
}

/**
 * Vejde se nákup `bought` hloučkům `groups`, když napřed prodají `sold`? Prodané zboží uvolní tolik
 * místa, kolik váží (kořist, náklad stáda i jídlo se počítají do nosnosti); zboží mimo kořist jde do
 * nákladu stáda, které smí nést jen hlouček, kterému patří.
 */
export function purchaseFits(
  s: JourneyState,
  groupIds: readonly number[],
  bought: TradeGoods,
  sold: TradeGoods = {},
): boolean {
  if (goodsWeightKg(bought) > roomForPurchase(s, groupIds) + goodsWeightKg(sold) + EPS)
    return false;
  const other = GOODS.some((g) => LOOT_KEY[g] === undefined && (bought[g] ?? 0) > EPS);
  return !(other && s.herd !== undefined && !groupIds.includes(s.herd.group));
}

/**
 * Naloží nákup `bought` (mutuje): obilí napřed do jídla lidí (`foodKg` do jejich volného místa),
 * zbytek obilí a ostatní jídlo, víno a vosk jako kořist (`loadGoods`), ostatní zboží do nákladu
 * stáda. Nevejde-li se celý nákup (`purchaseFits`), nic se nezmění a vrátí false – nekupuje se
 * napůl.
 */
export function loadPurchase(
  s: JourneyState,
  groupIds: readonly number[],
  bought: TradeGoods,
): boolean {
  if (!purchaseFits(s, groupIds, bought)) return false;
  const other = GOODS.filter((g) => LOOT_KEY[g] === undefined && (bought[g] ?? 0) > EPS);
  const people = plunderersIn(s, groupIds);
  let grain = bought.grain ?? 0;
  for (const m of people) {
    const take = Math.min(roomOf(m), grain);
    if (take <= EPS) continue;
    m.foodKg = (m.foodKg ?? 0) + take;
    grain -= take;
  }
  const loot: Partial<Record<keyof LootFood, number>> = {};
  for (const good of GOODS) {
    const key = LOOT_KEY[good];
    if (key === undefined) continue;
    const amount = good === 'grain' ? grain : (bought[good] ?? 0);
    if (amount > EPS) loot[key] = amount;
  }
  if (Object.keys(loot).length > 0) loadGoods(s, loot, groupIds);
  if (other.length > 0) {
    const group = s.herd?.group ?? groupIds[0];
    if (group === undefined) return false;
    const herd = s.herd ?? { group, livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 } };
    const into = (herd.goods ??= {});
    for (const good of other) into[good] = (into[good] ?? 0) + (bought[good] ?? 0);
    s.herd = herd;
  }
  return true;
}

/** Odebere `kg` kořisti z nosičů hloučků `groups` v opačném pořadí nakládání (vozy, pak lidé). */
function removeLootKg(s: JourneyState, groups: ReadonlySet<number>, kg: number): void {
  let left = kg;
  const carts = cartsOf(s, groups);
  for (let i = carts.length - 1; i >= 0 && left > EPS; i--) {
    const c = carts[i]!;
    const take = Math.min(c.lootKg ?? 0, left);
    if (take <= 0) continue;
    const rest = (c.lootKg ?? 0) - take;
    if (rest > EPS) c.lootKg = rest;
    else delete c.lootKg;
    left -= take;
  }
  const people: JourneyMember[] = plunderersIn(s, [...groups]);
  for (let i = people.length - 1; i >= 0 && left > EPS; i--) {
    const m = people[i]!;
    const take = Math.min(m.lootKg ?? 0, left);
    if (take <= 0) continue;
    const rest = (m.lootKg ?? 0) - take;
    if (rest > EPS) m.lootKg = rest;
    else delete m.lootKg;
    left -= take;
  }
}

/**
 * Složí prodané zboží `sold` (mutuje; množství ověřil `carriedForTrade`): z kořisti (skladba
 * `lootFood` a nosiči od posledního naloženého), pak z nákladu stáda a obilí naposled z jídla lidí
 * (`foodKg`). Co není na skladě, se přeskočí – volající ověřil.
 */
export function unloadGoods(s: JourneyState, groupIds: readonly number[], sold: TradeGoods): void {
  const groups = new Set(groupIds);
  for (const good of GOODS) {
    let left = sold[good] ?? 0;
    if (left <= EPS) continue;
    const key = LOOT_KEY[good];
    const mix = s.lootFood;
    if (key !== undefined && mix) {
      const take = Math.min(left, (mix[key] ?? 0) * lootShare(s, groups));
      if (take > EPS) {
        mix[key] = Math.max(0, (mix[key] ?? 0) - take);
        removeLootKg(s, groups, take);
        left -= take;
        if (mixKg(mix) <= EPS) delete s.lootFood;
      }
    }
    const cargo = herdGoods(s, groups);
    if (cargo && left > EPS) {
      const take = Math.min(left, cargo[good] ?? 0);
      if (take > 0) {
        const rest = (cargo[good] ?? 0) - take;
        if (rest > EPS) cargo[good] = rest;
        else delete cargo[good];
        left -= take;
      }
    }
    if (good === 'grain' && left > EPS) {
      const eaters = s.members.filter((m) => m.status === 'active' && groups.has(m.group));
      for (let i = eaters.length - 1; i >= 0 && left > EPS; i--) {
        const m = eaters[i]!;
        const take = Math.min(m.foodKg ?? 0, left);
        if (take <= 0) continue;
        const rest = (m.foodKg ?? 0) - take;
        m.foodKg = rest > EPS ? rest : 0;
        left -= take;
      }
    }
  }
}
