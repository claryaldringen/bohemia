// Mor ve vsi (disasters.md – Mor; plán 2026-12-04-plagues.md – Rozhodnutí plánu, body 7 a 8):
// nákaza začne v domácnosti (obydlí), která skupinu lidí hostila; domácnost onemocní druhý den,
// je nemocná `sickDays` dní a nepracuje (`isInjured`), každý v ní zemře s šancí `deathChance`
// v den ze seedu. Při onemocnění domácnost jednou losuje nákazu každé zdravé domácnosti vsi – do
// `nearM` (středy obydlí) `nearChance`, jinak `farChance`. Uzdravená domácnost se v tomtéž moru
// znovu nenakazí. Ves bez moru a bez vynucení nic z toho nemá – stav se nemění.

import { createRandom, deriveSeed } from '../../landscape/random';
import { bury } from '../buildings/cemetery';
import { deathWho } from '../people/estate';
import { removeDead } from '../people/kinship';
import { ageGroup, ageYears, isAway } from '../people/people';
import { inLuckyYears } from '../people/population';
import { PLAGUE } from '../rules/rules-contagion';
import { LUCKY_CHILD_DEATH_FACTOR } from '../rules/rules-people';
import { sendPlagueNews } from './plague-news';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { PlagueSource, PlagueState } from '../types/types-contagion';
import type { Person, Position, VillageState } from '../types';

/**
 * Domácnosti vsi, které dnes mohou mor chytit – obydlí (id), v nichž dnes bydlí aspoň jeden člověk
 * doma (kdo je pryč – `isAway`, mor nechytí; návrh Clauda), podle id.
 */
function households(state: VillageState, day: number): number[] {
  const ids = new Set<number>();
  for (const p of state.people) if (!isAway(p, day)) ids.add(p.dwellingId);
  return [...ids].sort((a, b) => a - b);
}

/** Obyvatelé obydlí, kteří jsou dnes doma, podle id. */
function presentOccupants(state: VillageState, dwellingId: number, day: number): Person[] {
  return state.people
    .filter((p) => p.dwellingId === dwellingId && !isAway(p, day))
    .sort((a, b) => a.id - b.id);
}

/**
 * Nový mor ve vsi (stav bez nemocných – domácnosti přidá volající); zpráva o moru do odchozí
 * schránky (Rozhodnutí plánu, bod 10 – `sendPlagueNews`).
 */
function startPlague(
  state: VillageState,
  day: number,
  source: PlagueSource,
  fromName: string | undefined,
): { plague: PlagueState; event: ChronicleEvent } {
  const plague: PlagueState = {
    since: day,
    source,
    ...(fromName === undefined ? {} : { fromName }),
    sick: {},
    done: [],
    dead: 0,
  };
  state.plague = plague;
  sendPlagueNews(state, day, day, false);
  return {
    plague,
    event: { day, kind: 'plague', source, ...(fromName === undefined ? {} : { fromName }) },
  };
}

/** Den onemocnění domácnosti s koncem nemoci `until`. */
const onsetOf = (until: number): number => until - PLAGUE.sickDays;

/** Může se domácnost v tomto moru nakazit? Ne, je-li nemocná (i čeká na onemocnění) nebo uzdravená. */
function canCatch(plague: PlagueState, dwellingId: number): boolean {
  return plague.sick[dwellingId] === undefined && !plague.done.includes(dwellingId);
}

/**
 * Nákaza vsi skupinou lidí (Rozhodnutí plánu, bod 7): domácnosti `dwellingIds` onemocní zítra
 * (nemocná ani uzdravená v tomtéž moru se znovu nenakazí). Ves bez moru dostane `plague` a zápis do
 * kroniky (odkud přišel); zavřená ves (`closed`) nic. Mutuje stav, vrátí zápisy do kroniky.
 */
export function catchPlague(
  state: VillageState,
  day: number,
  dwellingIds: readonly number[],
  source: PlagueSource,
  fromName?: string,
): ChronicleEvent[] {
  if (state.closed) return [];
  return catchPlagueEvenClosed(state, day, dwellingIds, source, fromName);
}

/**
 * Nákaza jako `catchPlague`, ale i do zavřené vsi – vojsko nepřítele se zavřenou vsí nezastaví
 * (disasters.md – Zavřená ves: „nakažené vojsko mor přinese“; Rozhodnutí plánu, bod 11).
 */
export function catchPlagueEvenClosed(
  state: VillageState,
  day: number,
  dwellingIds: readonly number[],
  source: PlagueSource,
  fromName?: string,
): ChronicleEvent[] {
  if (dwellingIds.length === 0) return [];
  const events: ChronicleEvent[] = [];
  let plague = state.plague;
  if (!plague) {
    const started = startPlague(state, day, source, fromName);
    plague = started.plague;
    events.push(started.event);
  }
  for (const id of [...dwellingIds].sort((a, b) => a - b)) {
    if (canCatch(plague, id)) plague.sick[id] = day + 1 + PLAGUE.sickDays;
  }
  return events;
}

/**
 * Domácnost (obydlí), která hostila skupinu tržního dne – ze seedu vsi a dne (`'plague-host:' +
 * den`) mezi domácnostmi, kde je dnes někdo doma. Ves bez lidí doma – null.
 */
export function plagueHostDwelling(state: VillageState, day: number): number | null {
  const ids = households(state, day);
  if (ids.length === 0) return null;
  const roll = createRandom(deriveSeed(state.seed, 'plague-host:' + day)).next();
  return ids[Math.min(ids.length - 1, Math.floor(roll * ids.length))]!;
}

/**
 * Krok dne (ráno, za úmrtími na rány – Rozhodnutí plánu, bod 7): vynucený mor (dev mód) dnes,
 * uzdravení domácností, jejichž nemoc skončila, onemocnění domácností nakažených včera (obyvatelé
 * doma `plagueUntil`, den úmrtí `plagueDeathDay` s šancí `deathChance` – hájení: dospělí a starší
 * 0, děti × `LUCKY_CHILD_DEATH_FACTOR`; los nákazy každé zdravé domácnosti), úmrtí dne (pohřeb na
 * Hřbitov – `bury`, nástupnictví týž den – `dynastyDay`) a konec moru, když už žádná domácnost není
 * nemocná (zpráva o konci do odchozí schránky – `sendPlagueNews`). Ves bez moru a bez vynucení hned
 * vrátí `[]` a stav nemění. Mutuje stav, vrátí kroniku.
 */
export function plagueDay(state: VillageState, day: number): ChronicleEvent[] {
  const forced = state.disasters?.override?.plague?.[day];
  if (!state.plague && forced === undefined) return [];
  const events: ChronicleEvent[] = [];
  let plague = state.plague;
  if (forced !== undefined) {
    if (!plague) {
      const started = startPlague(state, day, 'forced', undefined);
      plague = started.plague;
      events.push(started.event);
    }
    // vynucená domácnost onemocní hned dnes (přebije zavření i hájení nákazy)
    if (canCatch(plague, forced)) plague.sick[forced] = day + PLAGUE.sickDays;
  }
  if (!plague) return events;
  recover(state, plague, day);
  const onsets = Object.entries(plague.sick)
    .filter(([, until]) => onsetOf(until) === day)
    .map(([id]) => Number(id))
    .sort((a, b) => a - b);
  for (const id of onsets) fallIll(state, plague, id, day);
  events.push(...plagueDeaths(state, plague, day));
  if (Object.keys(plague.sick).length === 0) {
    events.push({ day, kind: 'plague-ended', dead: plague.dead });
    sendPlagueNews(state, day, plague.since, true);
    delete state.plague;
  }
  return events;
}

/**
 * Uzdravení: domácnost, jejíž nemoc dnes skončila (`until` ≤ den), jde do `done`; lidem s koncem
 * nemoci nejvýš dnes se klíče `plagueUntil` a `plagueDeathDay` smažou.
 */
function recover(state: VillageState, plague: PlagueState, day: number): void {
  for (const [key, until] of Object.entries(plague.sick)) {
    if (until > day) continue;
    const id = Number(key);
    delete plague.sick[id];
    if (!plague.done.includes(id)) plague.done.push(id);
  }
  for (const p of state.people) {
    if (p.plagueUntil === undefined || p.plagueUntil > day) continue;
    delete p.plagueUntil;
    delete p.plagueDeathDay;
  }
}

/**
 * Domácnost dnes onemocní: obyvatelé doma `plagueUntil` a los úmrtí (vlastní proud `'plague:' +
 * den + ':' + obydlí` – dva losy na člověka podle id: zda zemře, a den uvnitř nemoci od zítřka),
 * pak jeden los nákazy na každou zdravou domácnost (`'plague-spread:' + den + ':' + z + ':' + na`
 * – nezávisí na pořadí). Domácnost bez nikoho doma se nenakazí – vypadne z nemocných.
 */
function fallIll(state: VillageState, plague: PlagueState, dwellingId: number, day: number): void {
  const until = plague.sick[dwellingId]!;
  const people = presentOccupants(state, dwellingId, day).filter(
    (p) => (p.plagueUntil ?? 0) <= day,
  );
  if (people.length === 0) {
    delete plague.sick[dwellingId];
    return;
  }
  const lucky = inLuckyYears(state.foundedDay, day);
  const random = createRandom(deriveSeed(state.seed, `plague:${day}:${dwellingId}`));
  for (const p of people) {
    p.plagueUntil = until;
    const dies = random.next() < deathChance(p, day, lucky);
    const when = random.next();
    if (dies) p.plagueDeathDay = day + 1 + Math.floor(when * (PLAGUE.sickDays - 1));
  }
  const from = dwellingPosition(state, dwellingId);
  for (const id of households(state, day)) {
    if (id === dwellingId || !canCatch(plague, id)) continue;
    const to = dwellingPosition(state, id);
    const chance = near(from, to) ? PLAGUE.nearChance : PLAGUE.farChance;
    const roll = createRandom(deriveSeed(state.seed, `plague-spread:${day}:${dwellingId}:${id}`));
    if (roll.next() < chance) plague.sick[id] = day + 1 + PLAGUE.sickDays;
  }
}

/** Šance úmrtí nemocného: `deathChance`, v hájení dospělí a starší 0, děti × `LUCKY_CHILD_DEATH_FACTOR`. */
function deathChance(p: Person, day: number, lucky: boolean): number {
  if (!lucky) return PLAGUE.deathChance;
  return ageGroup(p, day) === 'child' ? PLAGUE.deathChance * LUCKY_CHILD_DEATH_FACTOR : 0;
}

/** Střed obydlí; obydlí, které ještě nestojí (zakladatelé na staveništi), nemá – je „daleko“. */
function dwellingPosition(state: VillageState, id: number): Position | null {
  return state.dwellings.find((d) => d.id === id)?.position ?? null;
}

/** Jsou středy obydlí nejvýš `nearM` od sebe? */
function near(a: Position | null, b: Position | null): boolean {
  if (!a || !b) return false;
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz <= PLAGUE.nearM * PLAGUE.nearM;
}

/**
 * Úmrtí dne: kdo má `plagueDeathDay` nejvýš dnes, zemře (kronika `death` s `cause: 'plague'`),
 * pohřbí se na Hřbitově (kdo je pryč, ne) a připočte se k mrtvým moru.
 */
function plagueDeaths(state: VillageState, plague: PlagueState, day: number): ChronicleEvent[] {
  const dying = state.people
    .filter((p) => p.plagueDeathDay !== undefined && p.plagueDeathDay <= day)
    .sort((a, b) => a.id - b.id);
  if (dying.length === 0) return [];
  const events: ChronicleEvent[] = [];
  const dead = new Set<number>();
  for (const p of dying) {
    dead.add(p.id);
    events.push({
      day,
      kind: 'death',
      group: ageGroup(p, day),
      age: ageYears(p.bornDay, day),
      cause: 'plague',
      ...deathWho(state, p, day),
      population: state.people.length - dead.size,
    });
    if (!isAway(p, day)) {
      const full = bury(state, day, p);
      if (full) events.push(full);
    }
  }
  plague.dead += dead.size;
  removeDead(state, day, dead);
  return events;
}
