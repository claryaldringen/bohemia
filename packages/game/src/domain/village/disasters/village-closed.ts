// Zavřená ves (disasters.md – Mor, Zavřená ves; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// bod 11; Martin 4. 12. 2026 – Otázka 2: „ok“). Ves zavře hráč tlačítkem na dvorci (ve vsi pod
// správcem správce – steward-plague.ts): kupci karavan bez tržního dne (mýto platí dál – vybírá se na
// cestě), výpravy ven nejedou (hráč, vesničané, správce, kovář, partner – „Ves je zavřená.“), cizí
// výprava na trh se vrátí s celým nákladem, dotaz na kováře a sňatek odpoví „ne“. Vlastní lidé, kteří
// se vrátí, počkají `PLAGUE.quarantineDays` za vsí (`away` druhu `quarantine`) – jedí doma,
// nepracují a nákazu nepřinesou (nesli ji nejvýš `PLAGUE.carryDays` = `quarantineDays`). Otevřením
// karanténa doběhne. Mutuje stav jako kroky dne; ves nezavřená se nemění.
import { createRandom, deriveSeed } from '../../landscape/random';
import { isAdult, isAway } from '../people/people';
import { PLAGUE } from '../rules/rules-contagion';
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
 * Zavřená ves se nemění – zavřel-li ji správce, hráčovo zavření ji nepřepíše (otevře ji tlačítko).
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
 * Otevře ves (mutuje stav): klíč `closed` se smaže a kronika `village-opened`. Lidé za vsí čekají
 * dál, dokud karanténa nedoběhne (`returnHome`). Otevřená ves se nemění.
 */
export function openVillage(state: VillageState, day: number, by: VillageGateBy): ChronicleEvent[] {
  if (!isVillageClosed(state)) return [];
  delete state.closed;
  return [{ day, kind: 'village-opened', by }];
}

/**
 * Lidé `ids` se vrátili k zavřené vsi (mutuje stav): kdo je doma a není pryč (`isAway`), čeká za
 * vsí do dne `day` + `PLAGUE.quarantineDays` (`away` druhu `quarantine` – jí doma, nepracuje; konec
 * `returnHome` s kronikou `people-back`). Kdo ve stavu není nebo je pryč jinak, zůstane, jak je.
 */
export function quarantineReturn(state: VillageState, day: number, ids: Iterable<number>): void {
  const wanted = new Set(ids);
  if (wanted.size === 0) return;
  const untilDay = day + PLAGUE.quarantineDays;
  for (const p of state.people) {
    if (!wanted.has(p.id) || isAway(p, day)) continue;
    p.away = { kind: 'quarantine', untilDay };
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
