import { WAR } from '../../war/rules-war';
import { cloneState } from '../core/clone';
import { AGE } from '../rules';
import type { Person, VillageState } from '../types';
import { craftHands } from '../crafts/craft-hands';
import { isLineMan } from './dynasty';
import { ageYears, isAway } from './people';

// Luk jako věc ve vsi (archery.md – Pravidla 6.17–6.20, 9): u člověka `Person.hasBow` a
// `Person.quiver`, u vsi zásoba `arms.bows` a `arms.arrows`. Luk mají zatím jen muži rodu od
// 14 let (Martin 10. 12. 2026: „Zatím jen rod a lukař“); lukař přibude s řemeslem (plán luku –
// Úloha 8 a 10) a jen tady se doplní `isVillageArcher`.

/** Šípy v toulci plného střelce (`WAR.archery.quiver`). */
const FULL = WAR.archery.quiver;

/**
 * Střelec vsi (archery.md – Pravidla 6.16): muž rodu od 14 let, nebo muž domácnosti dílny lukaře,
 * který dělá řemeslo (`craftHands`), od 14 let. Ostatní vesničané luk nemají, ani když ho ves má.
 */
export function isVillageArcher(
  state: Pick<VillageState, 'dwellings' | 'people'>,
  person: Person,
  day: number,
): boolean {
  if (isLineMan(person) && ageYears(person.bornDay, day) >= AGE.adult) return true;
  return isBowyerHand(state, person, day);
}

/**
 * Muž domácnosti dílny lukaře, který dělá řemeslo (`craftHands` – ne žena), od 14 let; s `young`
 * i mladší (chlapec, který se v dílně učí – `bowyerTargets` mu chystá luk předem).
 */
export function isBowyerHand(
  state: Pick<VillageState, 'dwellings' | 'people'>,
  person: Person,
  day: number,
  young = false,
): boolean {
  if (person.sex === 'female') return false;
  if (!young && ageYears(person.bornDay, day) < AGE.adult) return false;
  const home = state.dwellings.find((d) => d.id === person.dwellingId);
  if (home?.workshop?.craft !== 'bowyer') return false;
  const members = state.people.filter((p) => p.dwellingId === home.id);
  return craftHands(members, day).some((p) => p.id === person.id);
}

/**
 * Lukař se synem v dílně, který nepatří k rodu (archery.md – Lukař, bod 11–15): cvičí luk
 * (`bowyerTrainees`) a nese `bowStrength`; od 14 let s lukem střílí, mladší (od 10 let) cvičí
 * cvičným lukem. Ženy ne.
 */
export function isBowyerMan(
  state: Pick<VillageState, 'dwellings' | 'people'>,
  person: Person,
  day: number,
): boolean {
  return !isLineMan(person) && isBowyerHand(state, person, day, true);
}

/** Zásoba vsi (zapíše prázdnou, chybí-li). */
function stockOf(
  state: VillageState,
): { bows: number; arrows: number } & NonNullable<VillageState['arms']> {
  const arms = (state.arms ??= {});
  arms.bows ??= 0;
  arms.arrows ??= 0;
  return arms as { bows: number; arrows: number } & NonNullable<VillageState['arms']>;
}

/** Střelci doma bez luku, nejstarší první, pak podle `id` (Rozhodnutí plánu 9). */
function unarmed(state: VillageState, day: number): Person[] {
  return state.people
    .filter((p) => p.hasBow !== true && !isAway(p, day) && isVillageArcher(state, p, day))
    .sort((a, b) => a.bornDay - b.bornDay || a.id - b.id);
}

/**
 * Ráno (Rozhodnutí plánu 9; mutuje stav): napřed luky ze zásoby střelcům doma bez luku (nejstarší
 * první), pak toulce ze zásoby šípů střelcům doma s neúplným toulcem (v pořadí `id`). Kdo je pryč
 * (výprava, tažení, zajetí), toulec ani luk ze zásoby nedostane – nese si svůj. Bez zásoby nic.
 */
export function bowsDay(state: VillageState, day: number): void {
  const arms = state.arms;
  if (!arms || ((arms.bows ?? 0) <= 0 && (arms.arrows ?? 0) <= 0)) return;
  for (const p of unarmed(state, day)) {
    if ((arms.bows ?? 0) <= 0) break;
    arms.bows = (arms.bows ?? 0) - 1;
    p.hasBow = true;
    // luk ze zásoby přichází bez šípů – toulec se doplní níž
    p.quiver = 0;
  }
  const archers = state.people
    .filter((p) => p.hasBow === true && !isAway(p, day) && (p.quiver ?? FULL) < FULL)
    .sort((a, b) => a.id - b.id);
  for (const p of archers) {
    const stock = arms.arrows ?? 0;
    if (stock <= 0) break;
    const take = Math.min(FULL - (p.quiver ?? FULL), stock);
    arms.arrows = stock - take;
    const quiver = (p.quiver ?? FULL) + take;
    if (quiver >= FULL) delete p.quiver;
    else p.quiver = quiver;
  }
}

/**
 * Luk a šípy zemřelých doma (`dead`; mutuje stav – volat před jejich odebráním): luk a šípy z toulce
 * jdou do zásoby vsi (Pravidla 6.20). Kdo byl pryč (výprava, tažení, zajetí), luk nese svět – padlý
 * na bojišti ho nechal vítězi (`sweepField`), zajatý o něj přišel.
 */
export function stowBows(state: VillageState, day: number, dead: ReadonlySet<number>): void {
  for (const p of state.people) {
    if (!dead.has(p.id) || p.hasBow !== true || isAway(p, day)) continue;
    const arms = stockOf(state);
    arms.bows += 1;
    arms.arrows += Math.max(0, Math.min(FULL, p.quiver ?? FULL));
    delete p.hasBow;
    delete p.quiver;
  }
}

/** Zajatec přijde o luk i toulec (vezme je ten, kdo ho zajal – Pravidla 5.4); mutuje osobu. */
export function loseBow(p: Person): void {
  delete p.hasBow;
  delete p.quiver;
}

/**
 * Převod `archery-bows` (Pravidla 9): každý muž rodu od 14 let, který dnes střílí, si luk nechá
 * (`hasBow`) a dostane plný toulec (`quiver` chybí = plný); zásoba luků a šípů začne prázdná, chlapec
 * rodu, kterému bude 14 let až po převodu, potřebuje luk ze zásoby. **Jen jednou** – příznak
 * `archeryBows` zaručí, že se muž rodu, který luk později nemá, znovu neozbrojí. Vstupní stav nemění;
 * ves s příznakem vrací týž objekt (idempotentní).
 */
export function withArcheryBows(state: VillageState): VillageState {
  if (state.archeryBows) return state;
  const next = cloneState(state);
  for (const p of next.people) {
    if (isVillageArcher(next, p, next.lastDay) && p.hasBow !== true) p.hasBow = true;
  }
  next.archeryBows = true;
  return next;
}
