// Zpráva o moru (news.md – Mor, body 1–5; disasters.md – Mor; Martin 8. 12. 2026: „Ano“ – jedna
// kategorie zpráv): zpráva jako ostatní (`VillageState.tidings`). Ves, ve které mor vypukl nebo
// přešel, si to zapíše sama o sobě (`hearOwnPlague` – mor s prázdným `villageId`) a dává to každému,
// kdo od ní odchází; odesílatele a vzdálenost doplní doručovatel (`resolveTidings`). Pošta do 3 map
// skončila – ves se o moru dozví, až k ní někdo přijde. Lidé vsi sami nejdou, kde o moru vědí
// (vesničané, kovář, sňatky, správce – cíle bere `travelNearby`), správce zavírá podle zprávy do
// `PLAGUE.newsMaps` map. Výpravu hráče zpráva nezastaví.

import { mergeTidings, ownPlague, type Tiding, type TidingFact } from '../../world/tidings';
import { hearTidings } from '../core/tidings';
import { PLAGUE } from '../rules/rules-contagion';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { PlagueNews } from '../types/types-contagion';
import type { VillageState } from '../types';

type PlagueFact = Extract<TidingFact, { kind: 'plague' }>;

/**
 * Mor ve vsi začal (`sick`), nebo přešel, v den `day` (mutuje): ves si to zapíše sama o sobě
 * (news.md – Mor, bod 1). Ves mimo zprávy (bez `tidings` – testy, kalibrace, zlaté otisky) nic –
 * zprávou by přešla na „novinky jen ze zpráv“.
 */
export function hearOwnPlague(state: VillageState, day: number, sick: boolean): void {
  if (state.tidings === undefined) return;
  hearTidings(state, [ownPlague(day, sick)], day, 'self');
}

/** Poslední zpráva vsi o moru v cizí vsi `villageId`; žádná – null. */
function plagueFactOf(
  tidings: readonly Tiding[] | undefined,
  villageId: string,
): PlagueFact | null {
  for (const t of tidings ?? []) {
    if (t.fact.kind === 'plague' && t.fact.villageId === villageId) return t.fact;
  }
  return null;
}

/** Ví ves o moru ve vsi `villageId` (poslední zpráva o ní říká „mor je“)? Lidé vsi tam sami nejdou. */
export function plagueKnownIn(state: Pick<VillageState, 'tidings'>, villageId: string): boolean {
  if (villageId === '') return false;
  return plagueFactOf(state.tidings, villageId)?.sick === true;
}

/** Ví ves o moru v cizí vsi do `PLAGUE.newsMaps` map (správce zavírá)? */
export function plagueNewsNear(state: Pick<VillageState, 'tidings'>): boolean {
  return (state.tidings ?? []).some(
    (t) =>
      t.fact.kind === 'plague' &&
      t.fact.villageId !== '' &&
      t.fact.sick &&
      t.fact.cells !== undefined &&
      t.fact.cells <= PLAGUE.newsMaps,
  );
}

/** Zpráva o moru z doby pošty do 3 map (`PlagueNews`) jako zpráva: mor tam je od `since`. */
function factOfNews(news: PlagueNews, seen: number, sick: boolean): TidingFact {
  return {
    kind: 'plague',
    villageId: news.villageId,
    name: news.name,
    cell: null,
    seen,
    sick,
    cells: news.cells,
  };
}

/**
 * Zpráva o moru ze schránky z doby pošty do 3 map (událost `plague-news` zapsaná před převodem –
 * mutuje): začátek = mor tam je od začátku moru, konec = mor přešel v den události `day`. Kronika
 * nic (jako dřív).
 */
export function applyPlagueNews(
  state: VillageState,
  day: number,
  news: PlagueNews,
  ended: boolean,
): ChronicleEvent[] {
  hearTidings(state, [factOfNews(news, ended ? day : news.since, !ended)], day, 'messenger');
  return [];
}

/**
 * Převod `plague-news-tidings` (plán zpráv – Úloha 6): zprávy o moru z doby pošty do 3 map
 * (`plagueNews`) se stanou zprávami – mor tam je k začátku moru (`seen = since`, `sick: true`,
 * vzdálenost `cells` zůstává), ves je zná od začátku moru; zastaralé zmizí (`mergeTidings`). Odchozí
 * zprávy o moru bez cíle (`plague-news`) zmizí – poštu do 3 map nikdo nedoručí. Idempotentní; ves
 * bez obou se nemění; vstup nemění.
 */
export function withPlagueNewsTidings(state: VillageState): VillageState {
  const outbox = state.outbox ?? [];
  const sent = outbox.filter((m) => m.body.kind === 'plague-news');
  if (state.plagueNews === undefined && sent.length === 0) return state;
  const next: VillageState = { ...state };
  if (sent.length > 0) {
    const rest = outbox.filter((m) => m.body.kind !== 'plague-news');
    if (rest.length > 0) next.outbox = rest;
    else delete next.outbox;
  }
  const news = state.plagueNews ?? [];
  delete next.plagueNews;
  if (news.length === 0) return next;
  const byKey = new Map<string, Tiding>();
  for (const t of state.tidings ?? []) {
    if (t.fact.kind === 'plague') byKey.set(t.fact.villageId, t);
  }
  const added: Tiding[] = [];
  for (const n of news) {
    const known = byKey.get(n.villageId);
    if (known?.fact.kind === 'plague' && known.fact.seen >= n.since) continue;
    added.push({ fact: factOfNews(n, n.since, true), since: n.since });
  }
  const kept = (state.tidings ?? []).filter(
    (t) => t.fact.kind !== 'plague' || !added.some((a) => sameVillage(a, t)),
  );
  next.tidings = mergeTidings([...kept, ...added], [], state.lastDay).next;
  return next;
}

function sameVillage(a: Tiding, b: Tiding): boolean {
  return (
    a.fact.kind === 'plague' && b.fact.kind === 'plague' && a.fact.villageId === b.fact.villageId
  );
}
