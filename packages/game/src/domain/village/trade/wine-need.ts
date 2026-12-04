// Roční potřeba vína vsi pro trh (wine.md – Obchod; Rozhodnutí plánu, bod 8): příděly dnešních lidí
// na rok a přijímání v kostelech s knězem. Čisté funkce, stav nemění. Nabídka na trhu je zásoba
// nad touto potřebou, shánění jen chybějící víno na rok přijímání.
import { isSlave } from '../people/slaves';
import { ageGroup } from '../people/people';
import { lordFamily } from '../people/lord';
import { WINE } from '../rules';
import type { VillageState } from '../types';

/** Dní v roce pro roční příděl (jako `DAYS_PER_YEAR` u kostela). */
const DAYS_PER_YEAR = 365.25;

/** Kostely ve vsi s živým knězem (každý chce na přijímání `WINE.communionLPerYear`). */
function communionChurches(state: Pick<VillageState, 'churches' | 'people'>): number {
  return (state.churches ?? []).filter(
    (c) => c.priestId !== undefined && state.people.some((p) => p.id === c.priestId),
  ).length;
}

/** Víno na rok přijímání (l): kostely s knězem × `communionLPerYear`; bez kostela 0. */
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

/** Roční potřeba vína vsi (l): pití dnešních lidí + přijímání. */
export function wineYearNeedL(state: VillageState, day: number): number {
  return drinkingNeedL(state, day) + communionNeedL(state);
}
