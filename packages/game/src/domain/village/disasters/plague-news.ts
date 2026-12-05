// Zpráva o moru (disasters.md – Mor; plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 10; Martin
// 4. 12. 2026 – Otázka 2: „ok“ – vesničané sami jen nejezdí tam, kde o moru vědí): ves, ve které
// mor vypukl, zapíše do odchozí schránky zprávu bez cíle při začátku a při konci moru, pošta ji
// rozešle do vsí do `PLAGUE.newsMaps` map (`deliverVillageMail`). Příjemce si ves zapíše do
// `plagueNews` a lidé vsi tam sami nejdou – vesničané, kovář, sňatky ani správce (cíle bere
// `travelNearby`). Výpravu hráče zpráva nezastaví. Ves bez zpráv – nic se nemění.

import type { ChronicleEvent } from '../types/types-chronicle';
import type { PlagueNews } from '../types/types-contagion';
import type { VillageMail } from '../types/types-market';
import type { VillageState } from '../types';

/** `ref` zprávy o moru se začátkem `since` v odchozí schránce vsi (začátek, nebo konec moru). */
export function plagueNewsRef(since: number, ended: boolean): string {
  return `plague-news:${since}:${ended ? 'end' : 'start'}`;
}

/**
 * Zpráva o moru se začátkem `since` v den `day` – začátek, nebo konec (`ended`). Bez cíle – rozešle ji
 * pošta; odesílatele a vzdálenost doplní pošta každému příjemci zvlášť.
 */
export function plagueNewsMail(day: number, since: number, ended: boolean): VillageMail {
  return {
    villageId: '',
    day,
    ref: plagueNewsRef(since, ended),
    body: {
      kind: 'plague-news',
      news: { villageId: '', name: '', cells: 0, since },
      ...(ended ? { ended: true as const } : {}),
    },
  };
}

/**
 * Zpráva o moru do odchozí schránky vsi (mutuje): začátek (den nákazy `since` – zároveň den zprávy),
 * nebo konec (`ended`, den konce `day`) – `plagueNewsMail`.
 */
export function sendPlagueNews(
  state: VillageState,
  day: number,
  since: number,
  ended: boolean,
): void {
  (state.outbox ??= []).push(plagueNewsMail(day, since, ended));
}

/**
 * Ves končí (vymřela, opuštěná – `endVillage`) s morem: sousedům jde konec moru, ať tam zase smějí
 * (jinak by zprávu drželi navždy). Ves bez moru nic.
 */
export function plagueNewsOnEnd(state: VillageState, day: number): void {
  if (state.plague) sendPlagueNews(state, day, state.plague.since, true);
}

/**
 * Zpráva o moru dorazila (mutuje – událost schránky `plague-news`): začátek ves zapíše na konec
 * `plagueNews` (táž ves jen jednou – zpráva o novějším moru tétéž vsi starou nahradí, starší nic),
 * konec smaže zprávu téhož moru (jiný začátek nic); prázdný seznam se ze stavu smaže celý. Kronika
 * nic.
 */
export function applyPlagueNews(
  state: VillageState,
  news: PlagueNews,
  ended: boolean,
): ChronicleEvent[] {
  const list = state.plagueNews ?? [];
  const known = list.find((n) => n.villageId === news.villageId);
  let next: PlagueNews[];
  if (ended) next = list.filter((n) => n !== known || n.since !== news.since);
  else if (known && known.since >= news.since) next = list;
  else next = [...list.filter((n) => n !== known), { ...news }];
  if (next.length > 0) state.plagueNews = next;
  else delete state.plagueNews;
  return [];
}

/** Ví ves o moru ve vsi `villageId` (`plagueNews`)? Lidé vsi tam sami nejdou. */
export function plagueKnownIn(state: Pick<VillageState, 'plagueNews'>, villageId: string): boolean {
  return state.plagueNews?.some((n) => n.villageId === villageId) ?? false;
}
