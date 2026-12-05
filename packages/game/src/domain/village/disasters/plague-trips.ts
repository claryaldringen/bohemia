// Mor s výpravami na trh, kovářem souseda a hosty (disasters.md – Mor: „Skupina lidí – … obchodní
// výprava, nákup u sousedů, kovář souseda, … nevěsta – se nakazí ve vsi, kde je mor, a nese ho
// 30 dní. Kde skupina v té době stojí (tržní den, pobyt, návrat domů), tam mor přinese.“; plán
// 2026-12-04-plagues.md – Úloha 9, Rozhodnutí plánu, body 7 a 11). Výprava z vsi s morem nese mor
// k hostiteli (`MarketArrival.plague`), výprava a host, kteří stáli ve vsi s morem, si pamatují první
// den bez moru (`plagueUntil`) a donesou ho domů do domácností svých lidí. Zavřená domovská ves
// nechá vracející se lidi za vsí (`quarantineReturn`) – mor nepřinesou. Ves bez moru a skupina bez
// příznaku nic z toho nemají – stav se nemění. Mutuje stav jako kroky dne. Společné nositelům
// (ves s morem, den bez moru, domácnosti lidí) je v plague-carriers.ts (Úloha 11).

import { occupiedWorkshops } from '../crafts/crafts';
import { catchPlague, plagueHostDwelling } from './plague';
import {
  bringPlagueHome,
  carriesPlague,
  dwellingsOfPeople,
  plagueCarriedUntil,
  villageHasPlague,
} from './plague-carriers';
import { isVillageClosed } from './village-closed';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { AwayKind, Guest, MarketArrival, VillageState } from '../types';

/**
 * Hosté, kteří mor nesou domů (`guests-plague`): robota, služba a ochrana – vracejí se v pevný den
 * nebo odvoláním (`returnHome`). Útočiště, zajetí a tažení řeší válka (Úloha 11 plánu nákaz).
 */
const PLAGUE_GUEST_KINDS: ReadonlySet<AwayKind> = new Set<AwayKind>([
  'labor',
  'service',
  'protection',
]);

/**
 * Nese skupina, která v den `departDay` vyráží z vsi, mor ještě v den příchodu `arriveDay`? Ano, je-li
 * ve vsi mor (`villageHasPlague`) a dojde-li dřív, než ho přestane nést (`plagueCarriedUntil`) –
 * výprava na trh, hosté. Stav nemění.
 */
export function departsWithPlague(
  state: Pick<VillageState, 'plague'>,
  departDay: number,
  arriveDay: number,
): boolean {
  return (
    villageHasPlague(state) && carriesPlague(plagueCarriedUntil(undefined, departDay), arriveDay)
  );
}

/**
 * Den ve vsi s morem (mutuje stav – ráno po událostech schránky, před tržním dnem): výpravy na trhu
 * (ne cizí kupci – ty vede svět karavan) a hosté z roboty, služby a ochrany se nakazí – nesou mor do
 * dne `day + PLAGUE.carryDays` (`plagueUntil`). Ves bez moru nic.
 */
export function plagueExposureDay(state: VillageState, day: number): void {
  if (!villageHasPlague(state)) return;
  for (const visitor of state.market?.visitors ?? []) {
    if (!visitor.merchant) visitor.plagueUntil = plagueCarriedUntil(visitor.plagueUntil, day);
  }
  for (const guest of state.guests ?? []) {
    if (PLAGUE_GUEST_KINDS.has(guest.kind)) {
      guest.plagueUntil = plagueCarriedUntil(guest.plagueUntil, day);
    }
  }
}

/**
 * Výprava s morem přijela na trh (mutuje stav – `joinMarket`): nakazí domácnost, která ji hostí –
 * partner za hledajícím domácnost hledajícího, jinak hostitele tržního dne ze seedu
 * (`plagueHostDwelling`). Kovář souseda (`service`) jako zdroj `smith`, ostatní `market`. Výprava
 * bez moru nic.
 */
export function arrivalBringsPlague(
  state: VillageState,
  day: number,
  arrival: MarketArrival,
): ChronicleEvent[] {
  if (!arrival.plague) return [];
  const seekerId = arrival.kin?.seekerId;
  const seeker = seekerId === undefined ? undefined : state.people.find((p) => p.id === seekerId);
  const host = seeker?.dwellingId ?? plagueHostDwelling(state, day);
  if (host === null) return [];
  return catchPlague(state, day, [host], arrival.service ? 'smith' : 'market', arrival.fromName);
}

/**
 * Domácnost kováře, který šel kovat koně jiné vsi (kovárna s mužem – v kovárnách podle id, jako
 * `smithAtHome`; výprava kováře si osobu nepamatuje). Bez kovárny null.
 */
function smithHousehold(state: VillageState): number | null {
  for (const forge of occupiedWorkshops(state, 'smith')) {
    if (state.people.some((p) => p.dwellingId === forge.id && p.sex !== 'female')) return forge.id;
  }
  return null;
}

/**
 * Výprava se vrátila s morem (mutuje stav – `applyMarketResult`): nakazí domácnosti lidí `ids`
 * (nosiči losem – `returningPorters`, vrácení a koupení lidé), výprava kováře (`smith`) domácnost
 * kováře. `fromName` – hostitel trhu. Zavřená ves nic (`catchPlague`; lidé čekají za vsí).
 */
export function tripBringsPlagueHome(
  state: VillageState,
  day: number,
  ids: Iterable<number>,
  smith: boolean,
  fromName: string,
): ChronicleEvent[] {
  const dwellings = dwellingsOfPeople(state, ids);
  const forge = smith ? smithHousehold(state) : null;
  if (forge !== null && !dwellings.includes(forge)) dwellings.push(forge);
  return catchPlague(state, day, dwellings, smith ? 'smith' : 'market', fromName || undefined);
}

/**
 * Přijme ves hosty z roboty, služby nebo ochrany (`guests-arrive`)? Zavřená ne (Rozhodnutí plánu 11
 * – „ves … nikoho nepřijme“; návrh Clauda – Úloha 9): hosté čekají za vsí do svého návratu, nejedí
 * z jejích zásob a nepracují jí.
 */
export function admitsGuests(state: Pick<VillageState, 'closed'>): boolean {
  return !isVillageClosed(state);
}

/**
 * Hosté s morem přišli (mutuje stav – událost schránky `guests-arrive` s `plague`): nakazí domácnost,
 * která je hostí (`plagueHostDwelling`). `fromName` – jejich ves.
 */
export function guestsBringPlague(
  state: VillageState,
  day: number,
  fromName: string,
): ChronicleEvent[] {
  const host = plagueHostDwelling(state, day);
  return host === null ? [] : catchPlague(state, day, [host], 'guests', fromName);
}

/**
 * Hosté `leaving` dnes odcházejí (mutuje stav – `returnHome`, odvolaná ochrana): kdo mor ještě nese
 * (`plagueUntil`), toho hostitel ohlásí domovské vsi zprávou `guests-plague` v den odchodu (po
 * domovských vsích, id podle velikosti; `ref` `guests-plague:<den>:<id lidí>` – lidé jedné vsi
 * nejsou u dvou hostitelů najednou). Bez nositelů nic.
 */
export function guestsLeavePlague(
  state: VillageState,
  day: number,
  leaving: readonly Guest[],
): void {
  let byHome: Map<string, { ids: number[]; until: number }> | null = null;
  for (const guest of leaving) {
    if (!carriesPlague(guest.plagueUntil, day)) continue;
    byHome ??= new Map();
    const home = byHome.get(guest.ref.villageId) ?? { ids: [], until: 0 };
    home.ids.push(guest.ref.personId);
    home.until = Math.max(home.until, guest.plagueUntil!);
    byHome.set(guest.ref.villageId, home);
  }
  if (!byHome) return;
  const outbox = (state.outbox ??= []);
  for (const [villageId, { ids, until }] of byHome) {
    const personIds = [...new Set(ids)].sort((a, b) => a - b);
    outbox.push({
      villageId,
      day,
      ref: `guests-plague:${day}:${personIds.join(',')}`,
      body: { kind: 'guests-plague', personIds, until },
    });
  }
}

/**
 * Hostitel ohlásil, že lidé `personIds` od něj odešli s morem (mutuje stav – událost schránky
 * `guests-plague`): kdo je ještě na cestě (robota, služba, ochrana), nese ho domů
 * (`PersonAway.plagueUntil` – `returnHome`); kdo už je doma a mor ještě nese, nakazí svou domácnost
 * hned. Zavřená ves nic (vrácení čekají za vsí). Po `until` nic.
 */
export function receiveGuestsPlague(
  state: VillageState,
  day: number,
  personIds: readonly number[],
  until: number,
): ChronicleEvent[] {
  if (!carriesPlague(until, day)) return [];
  const wanted = new Set(personIds);
  const home: number[] = [];
  for (const p of state.people) {
    if (!wanted.has(p.id)) continue;
    if (p.away === undefined) home.push(p.id);
    else if (PLAGUE_GUEST_KINDS.has(p.away.kind)) {
      p.away.plagueUntil = Math.max(p.away.plagueUntil ?? 0, until);
    }
  }
  return bringPlagueHome(state, day, home, 'guests');
}
