import { WAR } from '../../war/rules-war';
import { isBowyerHand, isBowyerMan, isVillageArcher } from '../people/archers';
import { isLineMan } from '../people/dynasty';
import { ageYears, isAway, isInjured } from '../people/people';
import { AGE, BOWYER, LORD, MARKET } from '../rules';
import type { Dwelling, Person, VillageState, WorkshopActivity } from '../types';
import type { WorkshopLabor } from './crafts';

// Lukař (archery.md – Pravidla 6, Výroba): dílna dělá luky a šípy do potřeby vsi a hotové dává do
// zásoby vsi (`VillageState.arms.bows` a `arms.arrows`). Hrot na šíp ubude z `CraftStocks.arrowheads`
// (kovář vlastní vsi, nebo výprava z trhu – plán luku, Úloha 9). Čísla jsou v `BOWYER`.

/** Šípy v toulci plného střelce (`WAR.archery.quiver`). */
const FULL = WAR.archery.quiver;
/** Technická mez zaokrouhlení dílků práce (člověkodny ÷ práce na šíp). */
const EPSILON = 1e-9;

/** Potřeba vsi (archery.md – Pravidla 6.7; Rozhodnutí plánu 11). */
export interface BowyerTargets {
  /** Kolik luků ještě chybí (střelci bez luku a synové, kterým do roka bude 14, mínus zásoba). */
  bows: number;
  /** Kolik šípů ještě chybí (plné toulce všech střelců a zásoba jednoho toulce na střelce). */
  arrows: number;
}

/** Chlapec, který luk ještě nepotřebuje, ale do `BOWYER.bowAheadDays` dní mu bude 14 let. */
function growsIntoArcher(state: VillageState, person: Person, day: number): boolean {
  if (person.hasBow === true || person.sex === 'female') return false;
  if (ageYears(person.bornDay, day) >= AGE.adult) return false;
  if (ageYears(person.bornDay, day + BOWYER.bowAheadDays) < AGE.adult) return false;
  if (isLineMan(person)) return true;
  // syn v domácnosti dílny lukaře, který s ním dělá řemeslo (cvičným lukem, který se nepočítá, cvičí dřív)
  return isBowyerHand(state, person, day, true);
}

/**
 * Co lukař dnes vyrábí (archery.md – Pravidla 6.7; Rozhodnutí plánu 11): luky = střelci bez luku
 * a chlapci, kterým do roka bude 14 let, mínus luky v zásobě; šípy = plné toulce střelců (co jim
 * v toulcích chybí) a zásoba jednoho toulce na střelce, mínus šípy v zásobě. Jen čte stav.
 */
export function bowyerTargets(state: VillageState, day: number): BowyerTargets {
  const needs = bowyerNeeds(state, day);
  const orders = bowyerOrders(state, day);
  const stock = state.arms;
  return {
    bows: Math.max(0, needs.bows + orders.bows - (stock?.bows ?? 0)),
    arrows: Math.max(0, needs.arrows + orders.arrows - (stock?.arrows ?? 0)),
  };
}

/**
 * Luky a šípy na živé zakázky jiných vsí (archery.md – Pravidla 6.22; `VillageMarket.orders`):
 * luky a svazky po `FULL` šípech; lukař je dělá navíc k vlastní potřebě (markets.md – Rozhodnutí
 * plánu 3, bod 6). Vypršelé zakázky (`MARKET.orderDays`) se nepočítají.
 */
function bowyerOrders(state: VillageState, day: number): BowyerTargets {
  const out = { bows: 0, arrows: 0 };
  for (const order of state.market?.orders ?? []) {
    if (day - order.day > MARKET.orderDays) continue;
    if (order.good === 'bows') out.bows += order.amount;
    else if (order.good === 'arrowBundles') out.arrows += order.amount * FULL;
  }
  return out;
}

/**
 * Vlastní potřeba vsi bez zásoby a zakázek (archery.md – Pravidla 6.7; Rozhodnutí plánu 11): luky
 * pro střelce bez luku a chlapce, kterým do roka bude 14 let, a šípy do plných toulců střelců
 * s rezervou jednoho toulce na střelce. Nad ni ves nabízí luky a svazky na trhu (`craftOffer`).
 */
export function bowyerNeeds(state: VillageState, day: number): BowyerTargets {
  let archers = 0;
  let unarmed = 0;
  let missing = 0;
  for (const p of state.people) {
    if (isVillageArcher(state, p, day)) {
      archers++;
      if (p.hasBow !== true) {
        unarmed++;
        missing += FULL;
      } else {
        missing += FULL - Math.max(0, Math.min(FULL, p.quiver ?? FULL));
      }
    } else if (growsIntoArcher(state, p, day)) {
      unarmed++;
    }
  }
  return { bows: unarmed, arrows: missing + BOWYER.reserveQuivers * FULL * archers };
}

/**
 * Den dílny lukaře (mutuje stav): práce dne (po výkonu podle praxe) jde napřed na luky, pak na šípy
 * do potřeby – hrot ubude ze zásoby dílny; bez hrotů se dělají jen luky. Hotové jde do zásoby vsi,
 * rozdělaná práce na dalším kuse se přenáší do dalšího dne. Práce zahrnuje i živé zakázky
 * jiných vsí na luky a svazky šípů (`bowyerOrders` – archery.md, Pravidla 6.22).
 */
export function workBowyer(
  state: VillageState,
  day: number,
  dwelling: Dwelling,
  labor: Pick<WorkshopLabor, 'craft' | 'skill'>,
): WorkshopActivity {
  const workshop = dwelling.workshop!;
  const targets = bowyerTargets(state, day);
  const stocks = (state.crafts ??= { charcoalKg: 0, potteryKg: 0 });
  const heads = stocks.arrowheads ?? 0;
  if (targets.bows <= 0 && targets.arrows <= 0) {
    delete workshop.bowyerWork;
    return 'resting';
  }
  if (targets.bows <= 0 && heads < 1) {
    delete workshop.bowyerWork;
    return 'no-heads';
  }
  const unit = BOWYER.arrowManDays;
  const bowUnits = Math.round(BOWYER.bowManDays / unit);
  const work = (workshop.bowyerWork ?? 0) + labor.craft * labor.skill;
  if (work <= 0) return 'resting';
  let units = work / unit + EPSILON;
  const bows = Math.min(targets.bows, Math.floor(units / bowUnits));
  units -= bows * bowUnits;
  // šípy až po všech chybějících lucích – nedodělaný luk práci drží
  const arrows = bows < targets.bows ? 0 : Math.min(targets.arrows, heads, Math.floor(units));
  units -= arrows;
  if (bows > 0 || arrows > 0) {
    const arms = (state.arms ??= {});
    if (bows > 0) arms.bows = (arms.bows ?? 0) + bows;
    if (arrows > 0) {
      arms.arrows = (arms.arrows ?? 0) + arrows;
      stocks.arrowheads = heads - arrows;
    }
  }
  // rozdělaný kus drží dílna jen, když je ještě co dělat (jinak by práce přepadla)
  const bowsLeft = targets.bows > bows;
  const arrowsLeft = targets.arrows > arrows && heads > arrows;
  const carry = Math.max(0, units - EPSILON) * unit;
  if ((bowsLeft || arrowsLeft) && carry > 0) workshop.bowyerWork = carry;
  else delete workshop.bowyerWork;
  return 'producing';
}

/** Kdo z dílny lukaře dnes cvičí luk a kolik hodin (`bowyerTrainees`). */
export interface BowyerTrainee {
  person: Person;
  /** Hodiny luku dne (`LORD.hours` – syn 10–13 let `youth`, muž 14–44 let `man`, od 45 let `older`). */
  hours: number;
}

/**
 * Lidé z dílen lukaře, kteří dnes cvičí luk (archery.md – Lukař, bod 11–13; Rozhodnutí plánu 13):
 * dílna s aktivitou `training` (nic k výrobě a rod nepomáhá na poli – `restingCrafters`), v ní
 * lukař a jeho synové od 10 let (`isBowyerMan`; muži rodu cvičí s rodinou, ženy ne). Hodiny podle věku
 * jako u rodu, ale celé do luku – boj ani jízdu lukař necvičí. Zraněný a pryč necvičí (výcvik dne
 * je zapomíná sám). Jen čte stav.
 */
export function bowyerTrainees(state: VillageState, day: number): BowyerTrainee[] {
  const out: BowyerTrainee[] = [];
  for (const d of state.dwellings) {
    if (d.workshop?.craft !== 'bowyer' || d.workshop.activity !== 'training') continue;
    for (const p of state.people) {
      if (p.dwellingId !== d.id || isInjured(p, day) || isAway(p, day)) continue;
      const age = ageYears(p.bornDay, day);
      if (age < LORD.youthFrom || !isBowyerMan(state, p, day)) continue;
      const kind = age >= AGE.elder ? 'older' : age < AGE.adult ? 'youth' : 'man';
      out.push({ person: p, hours: LORD.hours[kind] });
    }
  }
  return out.sort((a, b) => a.person.id - b.person.id);
}
