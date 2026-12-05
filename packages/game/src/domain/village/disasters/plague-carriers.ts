// Nositelé moru – skupiny lidí mimo trh (disasters.md – Mor: „Skupina lidí … se nakazí ve vsi, kde
// je mor, a nese ho 30 dní. Kde skupina v té době stojí …, tam mor přinese.“; plán
// 2026-12-04-plagues.md – Úloha 11): vojsko, výjezd vojvody, zajatci a osadníci. Skupina si pamatuje
// první den bez moru (`plagueUntil`); kam dojde dřív, nakazí domácnosti svých lidí, vojsko
// a výjezd i cizí ves. Ves bez moru a skupina bez příznaku nic z toho nemají.

import { PLAGUE } from '../rules/rules-contagion';
import { catchPlague, catchPlagueEvenClosed, plagueHostDwelling } from './plague';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { PlagueSource } from '../types/types-contagion';
import type { VillageJourney, VillageState } from '../types';

/**
 * Je ve vsi mor – aspoň jedna domácnost nemocná nebo nakažená (`plague.sick`; jako souhrn vsi
 * `VillageDigest.plague`)?
 */
export function villageHasPlague(state: Pick<VillageState, 'plague'>): boolean {
  return state.plague !== undefined && Object.keys(state.plague.sick).length > 0;
}

/**
 * Skupina se v den `day` potkala s morem: nese ho do dne `day + carryDays` (první den bez moru);
 * nese-li ho už déle, zůstane delší.
 */
export function plagueCarriedUntil(until: number | undefined, day: number): number {
  return Math.max(until ?? 0, day + PLAGUE.carryDays);
}

/** Nese skupina v den `day` mor (`until` = první den bez moru; chybí – nenese)? */
export function carriesPlague(until: number | undefined, day: number): boolean {
  return until !== undefined && day < until;
}

/** Obydlí lidí `ids`, kteří ve vsi jsou, podle id bez opakování. */
export function dwellingsOfPeople(
  state: Pick<VillageState, 'people'>,
  ids: Iterable<number>,
): number[] {
  const wanted = new Set(ids);
  const dwellings = new Set<number>();
  for (const p of state.people) if (wanted.has(p.id)) dwellings.add(p.dwellingId);
  return [...dwellings].sort((a, b) => a - b);
}

/**
 * Skupina s morem se vrátila domů (mutuje stav): domácnosti lidí `ids` se nakazí (`catchPlague` –
 * onemocní zítra; zavřená ves nic – vracející se lidé tam čekají za vsí). Vrátí zápisy do kroniky.
 */
export function bringPlagueHome(
  state: VillageState,
  day: number,
  ids: Iterable<number>,
  source: PlagueSource,
): ChronicleEvent[] {
  return catchPlague(state, day, dwellingsOfPeople(state, ids), source);
}

/**
 * Nakažené vojsko vyplenilo ves (mutuje stav): nakazí se domácnost ze seedu vsi a dne
 * (`plagueHostDwelling` – jako hostitel tržního dne), i ve vsi zavřené – vojsko nepřítele se
 * zavřenou vsí nezastaví (disasters.md – Zavřená ves). `fromName` – ves útočníka.
 */
export function armyBringsPlague(
  state: VillageState,
  day: number,
  fromName?: string,
): ChronicleEvent[] {
  const host = plagueHostDwelling(state, day);
  return host === null ? [] : catchPlagueEvenClosed(state, day, [host], 'army', fromName);
}

/**
 * Výjezd vojvody s morem stojí na mapě vsi (mutuje stav – událost `journey-plague`; plán nákaz
 * 2026-12-04, Dluhy): nakazí se domácnost ze seedu vsi a dne (`plagueHostDwelling` – jako hostitel
 * tržního dne). Zavřená ves nic – cizí lidé do ní nesmějí (`catchPlague`; vojsko se zavřenou vsí
 * nezastaví – `armyBringsPlague`). `fromName` – domovská ves výjezdu.
 */
export function journeyBringsPlague(
  state: VillageState,
  day: number,
  fromName?: string,
): ChronicleEvent[] {
  const host = plagueHostDwelling(state, day);
  return host === null ? [] : catchPlague(state, day, [host], 'journey', fromName);
}

/**
 * Osadníci založili ves v den `day` (mutuje stav nové vsi): nesou-li mor (`journey.plagueUntil` –
 * odešli z vsi s morem), nakazí se všechny domácnosti nové vsi – osadníci jsou jedna skupina.
 * Vrátí zápisy do kroniky.
 */
export function settlersBringPlague(
  state: VillageState,
  day: number,
  journey: Pick<VillageJourney, 'plagueUntil'> | undefined,
): ChronicleEvent[] {
  if (!carriesPlague(journey?.plagueUntil, day)) return [];
  const everyone = state.people.map((p) => p.id);
  return catchPlague(state, day, dwellingsOfPeople(state, everyone), 'settlers');
}
