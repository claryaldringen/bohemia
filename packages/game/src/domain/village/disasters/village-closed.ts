// Zavřená ves (disasters.md – Mor, Zavřená ves; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// bod 11; Martin 4. 12. 2026 – Otázka 2: „ok“). Ves zavírají hlídky (patrols.md – Pravidla 10,
// Rozhodnutí plánu 10; plán 2026-12-05-patrols – Úloha 6): stojí-li na mapě vsi její hlídka
// s úplným uzavřením, worker zapíše do schránky `patrol-closure` (`patrolClosure`); správce při moru
// hlídky pošle (steward-plague.ts, application/steward-guards.ts – Úloha 7). Kupci karavan bez tržního dne (mýto
// platí dál – vybírá se na cestě), výpravy ven nejedou (hráč, vesničané, správce, kovář, partner –
// „Ves je zavřená.“), cizí výprava na trh se vrátí s celým nákladem, dotaz na kováře a sňatek odpoví
// „ne“. Vlastní lidé, kteří se vrátí, počkají za vsí do otevření (`away` druhu `quarantine` bez dne
// návratu) – jedí doma, nepracují a nákazu nepřinesou; vrátí se den po otevření. Mutuje stav jako
// kroky dne; ves nezavřená se nemění.
import { createRandom, deriveSeed } from '../../landscape/random';
import { cloneState } from '../core/clone';
import { isAdult, isAway } from '../people/people';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { VillageClosed } from '../types/types-contagion';
import type { VillageState } from '../types';

/** Důvod, proč výprava ze zavřené vsi nejede (`checkMarketTrip`), u kurzoru ve webu. */
export const VILLAGE_CLOSED_REASON = 'Ves je zavřená.';

/** Kdo ves zavřel / otevřel. */
export type VillageGateBy = VillageClosed['by'];

/** Je ves zavřená (`VillageState.closed`)? */
export function isVillageClosed(state: Pick<VillageState, 'closed'>): boolean {
  return state.closed !== undefined;
}

/**
 * Zavře ves ode dne `day` (mutuje stav): `closed = { since, by }` a kronika `village-closed`.
 * Zavřená ves se nemění.
 */
export function closeVillage(
  state: VillageState,
  day: number,
  by: VillageGateBy,
): ChronicleEvent[] {
  if (isVillageClosed(state)) return [];
  state.closed = { since: day, by };
  return [{ day, kind: 'village-closed', by }];
}

/**
 * Otevře ves (mutuje stav): klíč `closed` se smaže a kronika `village-opened`. Lidé za vsí se vrátí
 * den po otevření (`releaseQuarantine`; konec `returnHome` s kronikou `people-back`). Otevřená ves
 * se nemění.
 */
export function openVillage(state: VillageState, day: number, by: VillageGateBy): ChronicleEvent[] {
  if (!isVillageClosed(state)) return [];
  delete state.closed;
  releaseQuarantine(state, day);
  return [{ day, kind: 'village-opened', by }];
}

/**
 * Zápis schránky `patrol-closure` (patrols.md – Rozhodnutí plánu 10): hlídky vsi ji úplně uzavřely
 * (`closed`), nebo odešly. Zavření: otevřená ves se zavře (`closeVillage` – kronika), ves zavřenou
 * bez hlídek (správce před Úlohou 7) hlídky převezmou bez kroniky – `by` a příznak `patrol`, správce ji
 * pak sám neotevře. Otevření: jen ves zavřenou hlídkami (`openVillage`). Stejný stav nic nemění.
 */
export function patrolClosure(
  state: VillageState,
  day: number,
  closed: boolean,
  by: VillageGateBy,
): ChronicleEvent[] {
  const now = state.closed;
  if (!closed) return now?.patrol === true ? openVillage(state, day, by) : [];
  if (now === undefined) {
    const events = closeVillage(state, day, by);
    state.closed!.patrol = true;
    return events;
  }
  if (now.patrol !== true || now.by !== by) state.closed = { since: now.since, by, patrol: true };
  return [];
}

/**
 * Převod (plán 2026-12-05-patrols – Úloha 6): tlačítko Zavřít ves na dvorci zaniklo – ves zavřenou
 * vojvodou bez hlídek (`by: 'lord'` bez `patrol`) otevře bez kroniky a lidé za vsí se vrátí den po
 * posledním dopočítaném dni (`releaseQuarantine`). Na kopii, jen jednou; jinak týž stav.
 */
export function withoutButtonClosure(state: VillageState): VillageState {
  if (state.closed?.by !== 'lord' || state.closed.patrol === true) return state;
  const next = cloneState(state);
  delete next.closed;
  releaseQuarantine(next, next.lastDay);
  return next;
}

/**
 * Lidé `ids` se vrátili k zavřené vsi (mutuje stav): kdo je doma a není pryč (`isAway`), čeká za
 * vsí do otevření (`away` druhu `quarantine` bez dne návratu – jí doma, nepracuje; den návratu dá
 * otevření – `releaseQuarantine`). U otevřené vsi (volající ji nevolá) vejde zítra. Kdo ve stavu není
 * nebo je pryč jinak, zůstane, jak je.
 */
export function quarantineReturn(state: VillageState, day: number, ids: Iterable<number>): void {
  const wanted = new Set(ids);
  if (wanted.size === 0) return;
  const closed = isVillageClosed(state);
  for (const p of state.people) {
    if (!wanted.has(p.id) || isAway(p, day)) continue;
    p.away = closed ? { kind: 'quarantine' } : { kind: 'quarantine', untilDay: day + 1 };
  }
}

/**
 * Ves se otevřela dne `day` (mutuje stav): kdo čeká za vsí (`quarantine`), vejde den po otevření
 * (`untilDay` = `day` + 1; kdo má návrat dřív – vsi zavřené před Úlohou 6 –, vejde dřív).
 */
function releaseQuarantine(state: VillageState, day: number): void {
  for (const p of state.people) {
    const away = p.away;
    if (away?.kind !== 'quarantine' || !isAway(p, day)) continue;
    if (away.untilDay === undefined || away.untilDay > day + 1) away.untilDay = day + 1;
  }
}

/**
 * Kdo z vesničanů nesl výpravu `key` (`count` nosičů; návrh Clauda – nosiče ves jako osoby
 * neeviduje, jde je jen počtem práce): `count` dospělých doma, kteří nejsou pryč, losem ze seedu vsi
 * a klíče výpravy (`'porters:' + key` – výsledek nezávisí na dni ani na kouscích dopočtu); má-li ves
 * dospělých méně, všichni. Id v pořadí losu; stav nemění.
 */
export function returningPorters(
  state: Pick<VillageState, 'people' | 'seed'>,
  day: number,
  key: string,
  count: number,
): number[] {
  if (!(count >= 1)) return [];
  const pool = state.people
    .filter((p) => isAdult(p, day) && !isAway(p, day))
    .map((p) => p.id)
    .sort((a, b) => a - b);
  const take = Math.min(Math.floor(count), pool.length);
  const random = createRandom(deriveSeed(state.seed, 'porters:' + key));
  // částečné míchání Fisher–Yates – prvních `take` je los bez opakování
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(random.next() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, take);
}
