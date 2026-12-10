import { looseGrainKg } from '../fields/grain-pits';
import { villageLegumesKg } from '../fields/legumes';
import { reservedSeedKg } from '../fields/seed';
import { villageCheeseKg } from '../livestock/dairy';
import { foodNeedPerDay } from '../people/people';
import type { VillageState } from '../types';
import { churchWineShare } from './church-stores';
import type { Eaten } from './diet';
import { tierMealOn } from './tier-meal-on';

// Zásoby domu podle obyvatel (groups.md, řádek 61 – Martin 8. 12. 2026: „ono spíš bude záležet na
// tom, kdo v domě bydlel“; disasters.md – Požár, Co shoří; návrh Clauda – plán
// 2026-12-09-house-plunder, Rozhodnutí plánu 3). Zásoby vsi jsou jedno číslo na potravinu; dům
// z nich drží díl podle toho, co z té potraviny dnes snědí jeho obyvatelé – po vrstvách stravy
// (`tierMeal`: rod vojvody, mistři huti, řemeslníci, ostatní), člověk vrstvy podíl vrstvy rovným
// dílem. Dvorec s rodem tak má většinu masa, sýra a vína, chalupy hlavně obilí. Jámy, stohy, dílny
// a dobytek nejsou zásoby domu. Požár i plenění berou zásoby domu odsud. Víno přijímání je
// v kostele (`churchWineShare` – plán 2026-12-10-church-attack, Otázka 1): domy mají víno bez dílu
// kostelů – domům ho shoří i vyplení o ten díl méně, i při náhodném požáru.

/** Potraviny domu: zrno mimo jámy, luštěniny, maso, sýr (kg) a víno (l). */
export type HouseFood = 'grainKg' | 'legumesKg' | 'meatKg' | 'cheeseKg' | 'wineL';
export type HouseStock = Record<HouseFood, number>;

export const HOUSE_FOODS: readonly HouseFood[] = [
  'grainKg',
  'legumesKg',
  'meatKg',
  'cheeseKg',
  'wineL',
];

const EMPTY: HouseStock = { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 };

/** Kolik z potraviny `food` vrstva dnes sní (kg, víno l). */
function eatenOf(eaten: Eaten, food: HouseFood): number {
  return Math.max(0, food === 'wineL' ? (eaten.wineL ?? 0) : eaten[food]);
}

/**
 * Podíl každého obydlí na každé potravině (0–1, součet přes obydlí 1, u vína 1 − díl kostelů
 * `churchWineShare`) ke dni `day`: co z potraviny
 * snědí obyvatelé domu (`Person.dwellingId`) ÷ co snědí obyvatelé všech domů. Vrstva sní své
 * (`tierMealOn` – totéž jídlo jako panel jídla), člověk vrstvy díl 1 ÷ počet obyvatel domů ve
 * vrstvě. Potravinu, kterou dnes nikdo z obyvatel domů nejí (šetřený sýr, víno bez pijáků), mají
 * domy podle potřeby jídla obyvatel (`foodNeedPerDay`), a nemá-li ji nikdo, rovným dílem na
 * člověka. Hosté (`state.guests`) a lidé bez stojícího obydlí (zakladatelé na staveništi) se
 * nepočítají. Každé obydlí vsi je v mapě (prázdné 0); nikdo v domech nebydlí – prázdná mapa.
 */
export function houseShares(state: VillageState, day: number): Map<number, HouseStock> {
  const homes = new Set(state.dwellings.map((d) => d.id));
  const residents = state.people.filter((p) => homes.has(p.dwellingId));
  const shares = new Map<number, HouseStock>();
  if (residents.length === 0) return shares;
  for (const d of state.dwellings) shares.set(d.id, { ...EMPTY });
  const { split, tiers } = tierMealOn(state, day);
  // kdo v rozdělení chybí, patří do zbytku vsi (poslední vrstva – `HungerSplit.groupOf`)
  const rest = split.needs.length - 1;
  const tierOf = (id: number): number => split.groupOf.get(id) ?? rest;
  const inTier = new Map<number, number>();
  for (const p of residents) inTier.set(tierOf(p.id), (inTier.get(tierOf(p.id)) ?? 0) + 1);
  const needs = residents.map((p) => Math.max(0, foodNeedPerDay(p, day)));
  const needTotal = needs.reduce((sum, need) => sum + need, 0);
  // víno přijímání drží kostely – domům zbude zbytek (bez sloužícího kostela celé)
  const houseWine = 1 - churchWineShare(state, day);
  for (const food of HOUSE_FOODS) {
    // díl každého obyvatele – po vrstvách, jinak podle potřeby jídla, jinak rovným dílem
    const eaten = residents.map((p) => {
      const tier = tiers.eaten[tierOf(p.id)];
      return tier ? eatenOf(tier, food) / inTier.get(tierOf(p.id))! : 0;
    });
    const eatenTotal = eaten.reduce((sum, kg) => sum + kg, 0);
    const parts = eatenTotal > 0 ? eaten : needTotal > 0 ? needs : residents.map(() => 1);
    const total = eatenTotal > 0 ? eatenTotal : needTotal > 0 ? needTotal : residents.length;
    const scale = food === 'wineL' ? houseWine : 1;
    residents.forEach((p, i) => {
      shares.get(p.dwellingId)![food] += (parts[i]! / total) * scale;
    });
  }
  return shares;
}

/**
 * Zásoby obydlí `dwellingId` ke dni `day` (kg, víno l): zásoby vsi × podíl domu (`houseShares`).
 * Zrno jen mimo zapečetěné jámy (`looseGrainKg`); `withoutSeed` – bez osiva (`reservedSeedKg` –
 * plenění: osivo zůstane, war.md – Kořist), `keptGrainKg` – bez zrna, které lidé odnesli při útěku.
 */
export function houseStock(
  state: VillageState,
  day: number,
  dwellingId: number,
  opts: { withoutSeed?: true; keptGrainKg?: number } = {},
): HouseStock {
  const share = houseShares(state, day).get(dwellingId);
  if (!share) return { ...EMPTY };
  const seed = opts.withoutSeed ? reservedSeedKg(state) : 0;
  const grain = Math.max(0, looseGrainKg(state) - seed - Math.max(0, opts.keptGrainKg ?? 0));
  return {
    grainKg: grain * share.grainKg,
    legumesKg: Math.max(0, villageLegumesKg(state)) * share.legumesKg,
    meatKg: Math.max(0, state.meatKg ?? 0) * share.meatKg,
    cheeseKg: Math.max(0, villageCheeseKg(state)) * share.cheeseKg,
    wineL: Math.max(0, state.wineL ?? 0) * share.wineL,
  };
}
