// Přijímání a pití vína (wine.md – K čemu víno je; plán vína – Rozhodnutí plánu, bod 7; Martin
// 3. 12. 2026: „Nějaké malé množství vína je potřeba kvůli přijímání. Pak ať víno pije hlavně
// nobilita a směrem k prostéímu čoověku méně“). Čisté funkce, stav nemění – zásobu `wineL` po pití
// ubere jídlo dne (`eat` – simulate-food.ts).
import { WINE } from '../rules';
import { communionNeedL } from '../trade/wine-need';
import type { VillageState } from '../types';
import { HUNGER_GROUPS, type HungerSplit } from './hunger-groups';
import { ageGroup, foodNeedPerDay } from './people';
import { isSlave } from './slaves';

/** Dní v roce pro denní díl přijímání (jako roční potřeba vína – `wine-need.ts`). */
const DAYS_PER_YEAR = 365.25;

/** Postavení pijáka – příděl `WINE.ration` a pořadí při nedostatku (šlechta, vesničané, otroci). */
type WineRank = keyof typeof WINE.ration;

/** Pořadí při nedostatku vína – po přijímání šlechta, vesničané, nakonec otroci. */
const RANKS: readonly WineRank[] = ['noble', 'free', 'slave'];

/** Kdo dnes pije: skupina přednosti v hladu (`hungerSplit`) a postavení. */
interface Drinker {
  group: number;
  rank: WineRank;
}

/** Víno vsi dnes. */
export interface WineDrink {
  /** Víno na přijímání dnes (l). */
  communionL: number;
  /** Vypito po skupinách `hungerSplit` (l) – pro vrstvy jídla. */
  byGroup: number[];
  /** Kolik lidí ve skupině dnes pilo – štěstí jako med. */
  drinkers: number[];
}

/**
 * Přijímání dnes (l): kostely s živým knězem × `WINE.communionLPerYear` ÷ 365,25 (wine.md –
 * Přijímání); bez kostela s knězem 0.
 */
export function communionTodayL(state: Pick<VillageState, 'churches' | 'people'>): number {
  return communionNeedL(state) / DAYS_PER_YEAR;
}

/**
 * Kdo dnes pije (Rozhodnutí plánu, bod 7): dnešní jedlíci vsi (potřeba jídla nad 0 – lidé pryč
 * ne, hosté ne), dospělí a starší. Šlechta = skupina 0 (`lordFamily` – rod ve dvorci, ve spravované
 * vsi rodina správce), otroci (`isSlave`), ostatní vesničané.
 */
function drinkersOf(state: VillageState, day: number, split: HungerSplit): Drinker[] {
  const rest = HUNGER_GROUPS - 1;
  const drinkers: Drinker[] = [];
  for (const p of state.people) {
    if (ageGroup(p, day) === 'child' || !(foodNeedPerDay(p, day) > 0)) continue;
    const group = split.groupOf.get(p.id) ?? rest;
    drinkers.push({ group, rank: isSlave(p) ? 'slave' : group === 0 ? 'noble' : 'free' });
  }
  return drinkers;
}

/** Kolik vína ves dnes chce (přijímání + příděly podle postavení – wine.md, K čemu víno je). */
export function wineWantedL(state: VillageState, day: number, split: HungerSplit): number {
  let litres = communionTodayL(state);
  for (const d of drinkersOf(state, day, split)) litres += WINE.ration[d.rank];
  return litres;
}

/**
 * Rozdělí zásobu `wineL` (přijímání → šlechta → vesničané → otroci), stav nemění. Každý piják
 * nejvýš svůj příděl `WINE.ration`; na koho celý příděl nevyjde, rozdělí si zbytek jeho postavení
 * rovným dílem a nižší nedostanou nic. Děti, lidé pryč a hosté nepijí.
 */
export function drinkWine(state: VillageState, day: number, split: HungerSplit): WineDrink {
  const byGroup = new Array<number>(HUNGER_GROUPS).fill(0);
  const drinkers = new Array<number>(HUNGER_GROUPS).fill(0);
  let left = Math.max(0, state.wineL ?? 0);
  const communionL = Math.min(left, communionTodayL(state));
  left -= communionL;
  const all = drinkersOf(state, day, split);
  for (const rank of RANKS) {
    const members = all.filter((d) => d.rank === rank);
    if (members.length === 0 || !(left > 0)) continue;
    const each = Math.min(WINE.ration[rank], left / members.length);
    for (const d of members) {
      byGroup[d.group] = (byGroup[d.group] ?? 0) + each;
      drinkers[d.group] = (drinkers[d.group] ?? 0) + 1;
    }
    left = Math.max(0, left - each * members.length);
  }
  return { communionL, byGroup, drinkers };
}

/** Kolik vína dnes lidé vypili celkem (l) – bez přijímání. */
export function drunkL(drink: WineDrink): number {
  return drink.byGroup.reduce((sum, l) => sum + l, 0);
}
