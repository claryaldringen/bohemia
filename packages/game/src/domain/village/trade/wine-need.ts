// Roční potřeba vína vsi pro trh (wine.md – Obchod; Rozhodnutí plánu, bod 8): příděly dnešních lidí
// na rok a přijímání v kostelech s knězem. Čisté funkce, stav nemění. Nabídka na trhu je zásoba
// nad touto potřebou, shánění jen chybějící víno na rok přijímání.
import { churchServes } from '../buildings/church-roof';
import { isSlave } from '../people/slaves';
import { ageGroup } from '../people/people';
import { lordFamily } from '../people/lord';
import { WINE } from '../rules';
import type { VillageState } from '../types';

/** Dní v roce pro roční příděl (jako `DAYS_PER_YEAR` u kostela). */
const DAYS_PER_YEAR = 365.25;

/**
 * Kostely ve vsi, které slouží – s živým knězem a se střechou (`churchServes`; vyhořelý kostel
 * neslouží – plán 2026-12-10-church-attack, Otázka 5); každý chce na přijímání
 * `WINE.communionLPerYear`.
 */
function communionChurches(state: Pick<VillageState, 'churches' | 'people'>): number {
  return (state.churches ?? []).filter((c) => churchServes(c, state)).length;
}

/** Víno na rok přijímání (l): sloužící kostely × `communionLPerYear`; bez kostela 0. */
export function communionNeedL(state: Pick<VillageState, 'churches' | 'people'>): number {
  return communionChurches(state) * WINE.communionLPerYear;
}

/**
 * Víno na rok pití (l): dospělí a starší podle skupiny – rod vojvody (`lordFamily`) `noble`,
 * otroci `slave`, ostatní `free`; děti nepijí.
 */
export function drinkingNeedL(state: VillageState, day: number): number {
  const family = lordFamily(state, day);
  const noble = new Set<number>(
    [
      ...(family.lord ? [family.lord] : []),
      ...family.trainees,
      ...family.household,
      ...family.others,
      ...family.wivesApart,
    ].map((p) => p.id),
  );
  let perDay = 0;
  for (const p of state.people) {
    if (ageGroup(p, day) === 'child') continue;
    perDay += isSlave(p)
      ? WINE.ration.slave
      : noble.has(p.id)
        ? WINE.ration.noble
        : WINE.ration.free;
  }
  return perDay * DAYS_PER_YEAR;
}

/** Technická mez, ne pravidlo: šum plovoucí čárky u celých mincí. */
const COIN_NOISE = 1e-9;

/**
 * Víno, které ves shání na přijímání (l – Martin 4. 12. 2026 na „ves koupí víno aspoň za celou
 * minci (≈ 180 l), víno se nekazí – vystačí na přijímání na roky, zbytek vypije šlechta; nebo
 * drobné nákupy pod minci platit zbožím?“: „První. Ale zároveň cena musí být daná tržně“): chybí-li
 * víno na rok přijímání (`communionNeedL` nad zásobou), tolik litrů, kolik dají celé mince –
 * nejméně jedna – za tržní cenu vína `coinsPerL` (mince za litr – `coinPriceOf`, cena trhu
 * posunutá nabídkou a poptávkou a hladina); jinak 0. Bez kostela s knězem 0.
 */
export function communionPurchaseL(
  state: Pick<VillageState, 'churches' | 'people' | 'wineL'>,
  coinsPerL: number,
): number {
  return wholeCoinsPurchase(communionNeedL(state) - Math.max(0, state.wineL ?? 0), coinsPerL);
}

/**
 * Nákup `missing` jednotek zboží za celé mince – nejméně jednu – za cenu `coinsPerUnit` (mince za
 * jednotku): tolik jednotek, kolik dají celé mince nahoru; nic nechybí nebo bez ceny 0. Nákup pod
 * minci by mincovní fáze zrušila (`basketOf` – `wholeCoinsDown`), proto víno na přijímání
 * (`communionPurchaseL`) i vosk na svíčky kostela (`market-stance.ts` – Martin 7. 12. 2026) ves shání
 * za celé mince (návrh Clauda u vosku).
 */
export function wholeCoinsPurchase(missing: number, coinsPerUnit: number): number {
  if (!(missing > COIN_NOISE) || !(coinsPerUnit > 0)) return 0;
  return Math.max(1, Math.ceil(missing * coinsPerUnit - COIN_NOISE)) / coinsPerUnit;
}

/** Roční potřeba vína vsi (l): pití dnešních lidí + přijímání. */
export function wineYearNeedL(state: VillageState, day: number): number {
  return drinkingNeedL(state, day) + communionNeedL(state);
}
