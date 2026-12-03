import { builtPiers } from '../boats/pier';
import { departedBy } from '../livestock/oxen';
import { BOATS, BOAT_DEMAND, FELLING_MAN_DAYS_PER_TREE } from '../rules';
import type { Boat, BoatDemand, ChronicleEvent, VillageState } from '../types';

// Monoxyly vsi (boats.md – Pravidla, Zbytek podle vozů): zásoba vsi jako vozy – vydlabe je tesař
// (carpentry.ts) z jedné klády, slouží BOATS.lifespanYears let. Kolik jich ves chce, se počítá
// z loňského provozu jako u vozů (wagons.md – Kolik vozů ves chce): k-tý člun se vyplatí, když loni
// ušetřil (nebo by ušetřil) víc práce, než stojí – práce tesaře a kácení klády na dobu jeho služby.
// Člun kotví u mola – ves bez hotového mola člun nechce (Rozhodnutí plánu, bod 3); ves s hotovým
// molem a bez uzavřeného roku člunů chce první člun. Kroky mutují stav – volat na klonu.

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;
const DAYS_PER_YEAR = 365;
/** Délka roku pro přepočet roku člunů (jako rok vozů – `closeCartYear`). */
const YEAR_DAYS = 365.25;

/** Čluny vsi (vsi bez člunů prázdné). */
export function villageBoats(state: Pick<VillageState, 'boats'>): Boat[] {
  return state.boats ?? [];
}

/** Stav člunu 0–1 – kolik mu zbývá ze služby (BOATS.lifespanYears; jako `cartCondition`). */
export function boatCondition(boat: Pick<Boat, 'builtDay'>, day: number): number {
  const age = (day - boat.builtDay) / (BOATS.lifespanYears * DAYS_PER_YEAR);
  return Math.min(1, Math.max(0, 1 - age));
}

/** Přidá hotový člun (mutuje stav); `day` je den vydlabání (`builtDay`). Id = největší + 1. */
export function addBoat(state: VillageState, day: number): Boat {
  const boats = (state.boats ??= []);
  const id = boats.reduce((max, b) => Math.max(max, b.id), 0) + 1;
  const boat = { id, builtDay: day };
  boats.push(boat);
  return boat;
}

/**
 * Čluny, které plují s výpravou (id – `TradeExpedition.boats`). S `workDay` jen výpravy, které už
 * vyrazily (`departedBy` – čluny práce dne); bez něj všechny (plán výpravy). Jako `cartsAway`.
 */
export function boatsAway(
  state: Pick<VillageState, 'boats' | 'trade'>,
  workDay?: number,
): Set<number> {
  const away = new Set<number>();
  if (villageBoats(state).length === 0) return away;
  for (const e of state.trade?.expeditions ?? []) {
    if (departedBy(e, workDay)) for (const id of e.boats ?? []) away.add(id);
  }
  return away;
}

/**
 * Čluny, které dosloužily (mutuje stav – krok dne): člun starší než BOATS.lifespanYears zmizí,
 * kronika `boat-worn-out`. Člun na výpravě doslouží až po návratu (jako `retireCarts`).
 */
export function retireBoats(state: VillageState, day: number): ChronicleEvent[] {
  const boats = state.boats;
  if (!boats || boats.length === 0) return [];
  const away = boatsAway(state);
  const events: ChronicleEvent[] = [];
  state.boats = boats.filter((boat) => {
    if (away.has(boat.id) || boatCondition(boat, day) > 0) return true;
    events.push({ day, kind: 'boat-worn-out' });
    return false;
  });
  return events;
}

/**
 * Cena člunu za rok (čd – boats.md, Zbytek podle vozů): vydlabání tesařem a kácení klády na
 * BOATS.lifespanYears služby (jako `cartYearCost`).
 */
export function boatYearCost(): number {
  return (BOATS.carveManDays + BOATS.logs * FELLING_MAN_DAYS_PER_TREE) / BOATS.lifespanYears;
}

/**
 * Kolik člunů ves chce (boats.md – Zbytek podle vozů, Kolik člunů): bez hotového mola žádný (člun
 * kotví u mola – Rozhodnutí plánu, bod 3). S molem podle loňského roku člunů tolik, kolik jich
 * ušetřilo víc, než stojí (`boatYearCost`), nejvýš BOAT_DEMAND.maxBoats; bez uzavřeného roku
 * čluny, které ves má, aspoň první (návrh Clauda – ves, která si postavila molo, člun chce).
 */
export function boatsWanted(state: Pick<VillageState, 'piers' | 'boats' | 'boatDemand'>): number {
  if (builtPiers(state).length === 0) return 0;
  const year = state.boatDemand?.lastYear;
  if (!year) return Math.min(BOAT_DEMAND.maxBoats, Math.max(1, villageBoats(state).length));
  const cost = boatYearCost();
  let wanted = 0;
  while (wanted < BOAT_DEMAND.maxBoats && (year.saved[wanted] ?? 0) > cost + EPSILON) wanted++;
  return wanted;
}

/** Čluny, které ves má (i na cestě), a ty, které se dělají v dílnách tesařů. */
export function boatsHad(state: Pick<VillageState, 'boats' | 'dwellings'>): number {
  let had = villageBoats(state).length;
  for (const d of state.dwellings) if (d.workshop?.boat) had++;
  return had;
}

/** Chce ves člun, který nemá (ani se nedělá v žádné dílně tesaře)? Jako `missingCart`. */
export function missingBoat(
  state: Pick<VillageState, 'piers' | 'boats' | 'boatDemand' | 'dwellings'>,
): boolean {
  const wanted = boatsWanted(state);
  return wanted > 0 && boatsHad(state) < wanted;
}

// --- rok člunů --------------------------------------------------------------------------------

/** Na setiny. */
function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Co by dnes čluny ušetřily (`addBoatDemand`). */
export interface BoatDemandToday {
  /**
   * Úspory práce (čd), které by dnes dal jeden člun na jedné jízdě nebo jednom dílu svozu –
   * jedna položka = jeden člun na den (jako jízdy dvoukoláku v `CartDemandToday.jobs`).
   */
  jobs: number[];
}

/** Rok člunů, který běží (mutuje stav – bez něj začne dnes). */
function runningDemand(state: VillageState, day: number): BoatDemand {
  const boatDemand = (state.boatDemand ??= {});
  return (boatDemand.demand ??= { from: day, saved: [] });
}

/**
 * Den provozu člunů (boats.md – Zbytek podle vozů, Kolik člunů; mutuje stav): k-tý člun dostane
 * k-tou největší dnešní úsporu (`today.jobs`) a přičte ji do roku člunů – nejvýš
 * BOAT_DEMAND.maxBoats člunů. I den bez práce rok člunů založí – ves s molem ví, že čluny
 * nepotřebovala. Volá se jen ve vsi s hotovým molem (simulate-work-apply.ts).
 */
export function addBoatDemand(state: VillageState, day: number, today: BoatDemandToday): void {
  const demand = runningDemand(state, day);
  const jobs = today.jobs
    .filter((j) => j > EPSILON)
    .map(cents)
    .sort((a, b) => b - a)
    .slice(0, BOAT_DEMAND.maxBoats);
  jobs.forEach((j, k) => {
    demand.saved[k] = cents((demand.saved[k] ?? 0) + j);
  });
}

/**
 * Konec roku člunů (1. 11. s rokem vozů – boats.md, Zbytek podle vozů; mutuje stav): rok člunů
 * dlouhý aspoň BOAT_DEMAND.minDays se uzavře (úspory k-tých člunů přepočtené na rok, na setiny)
 * a začne nový; kratší (molo postavené v létě) běží do dalšího 1. 11. Bez roku člunů nic.
 */
export function closeBoatYear(state: VillageState, day: number): void {
  const demand = state.boatDemand?.demand;
  if (!demand || day - demand.from < BOAT_DEMAND.minDays) return;
  const scale = YEAR_DAYS / (day - demand.from);
  state.boatDemand = {
    lastYear: { from: demand.from, saved: demand.saved.map((v) => cents(v * scale)) },
    demand: { from: day, saved: [] },
  };
}
