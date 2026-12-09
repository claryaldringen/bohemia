import { cloneState } from '../village/core/clone';
import { bringPlagueHome, carriesPlague } from '../village/disasters/plague-carriers';
import { guestsLeavePlague } from '../village/disasters/plague-trips';
import { isVillageClosed, quarantineReturn } from '../village/disasters/village-closed';
import { isDynastyTracked, lineMen } from '../village/people/dynasty';
import { chroniclePerson } from '../village/people/estate';
import { villageManorId } from '../village/people/manor';
import { ageYears, isAway, laborPerDay } from '../village/people/people';
import type {
  AwayKind,
  ChronicleEvent,
  ChroniclePerson,
  Guest,
  Person,
  PersonAway,
  VillageState,
} from '../village/types';
import { tidingsToCarry } from '../village/core/tidings';
import { VASSALAGE } from './rules-vassalage';

// Lidé pryč na čas a hosté (plán 2026-11-03 – rozhodnutí 11; vassalage.md – Lidé a robota). Kdo je
// pryč jen na čas (robota, služba, tažení, zajetí, ochrana), zůstává ve stavu domovské vsi
// s `Person.away` – doma nepracuje ani nejí (`isAway` v people.ts) – a hostitelská ves ho vede jako
// hosta (`VillageState.guests`): jí z jejích zásob a pracuje jí. Návrat je v pevný den (`untilDay`)
// v obou vsích zvlášť, bez události schránky – výsledek nezávisí na kouscích dopočtu.

/** Pořadí druhů nepřítomnosti v kronice návratu. */
const AWAY_KINDS: readonly AwayKind[] = [
  'labor',
  'service',
  'campaign',
  'captive',
  'protection',
  'refuge',
  'messenger',
  'journey',
  'quarantine',
];

/**
 * Kdo se v pevný den vrací z jiné vsi a k zavřené vsi počká za vsí (`quarantineReturn` – plán nákaz
 * 2026-12-04, Rozhodnutí plánu 11; návrh Clauda – disasters.md: „Vlastní lidé, kteří se vrátí,
 * počkají 30 dní za vsí“): robota, služba, ochrana a kovář od koní jiné vsi. Tažení, zajetí, výjezd,
 * útočiště a posel končí událostmi schránky (Úloha 11 plánu nákaz).
 */
const QUARANTINE_ON_RETURN: ReadonlySet<AwayKind> = new Set<AwayKind>([
  'labor',
  'service',
  'protection',
  'craft',
]);

/**
 * Pošle lidi `ids` pryč na čas (mutuje stav): dostanou `away` a zůstanou ve stavu vsi. Kdo je
 * v den `day` už pryč, zůstane u své nepřítomnosti.
 */
export function sendAway(
  state: VillageState,
  day: number,
  ids: readonly number[],
  away: PersonAway,
): void {
  const wanted = new Set(ids);
  for (const p of state.people) {
    if (wanted.has(p.id) && !isAway(p, day)) p.away = { ...away };
  }
}

/**
 * Začátek dne `day` (mutuje stav): kdo měl návrat do dneška, je zase doma (`away` zmizí) a hosté
 * s odchodem do dneška odejdou. Vrací zápis do kroniky – kolik lidí se vrátilo, po druzích; z tažení
 * i kdo (`who` – postavení a jméno, Martin 15. 11. 2026: „Z tažení se vrátil sedlák Bořivoj.“),
 * dezertéři zvlášť (`deserted`). Do zavřené vsi (`isVillageClosed`) se z roboty, služby, ochrany
 * a od koní jiné vsi (`QUARANTINE_ON_RETURN`) nevejde – čeká za vsí (`quarantineReturn`); konec
 * čekání je návrat `quarantine`. Mor (plán nákaz 2026-12-04 – Úloha 9): host, který odchází a mor
 * nese, ohlásí to hostitel domovské vsi (`guestsLeavePlague`); kdo se vrací s morem
 * (`PersonAway.plagueUntil`), nakazí svou domácnost (`bringPlagueHome` se zdrojem `guests`, kronika
 * `plague` za návraty).
 */
export function returnHome(state: VillageState, day: number): ChronicleEvent[] {
  if (state.guests !== undefined) {
    const leaving = state.guests.filter((g) => g.untilDay <= day);
    guestsLeavePlague(state, day, leaving);
    guestsLeaveTidings(state, day, leaving);
    const staying = state.guests.filter((g) => g.untilDay > day);
    if (staying.length === 0) delete state.guests;
    else if (staying.length !== state.guests.length) state.guests = staying;
  }
  let back: Map<AwayKind, number> | null = null;
  // z tažení po lidech (v pořadí stavu – id), řádný návrat a dezertéři zvlášť
  const campaign: { home: ChroniclePerson[]; deserted: ChroniclePerson[] } = {
    home: [],
    deserted: [],
  };
  const closed = isVillageClosed(state);
  let quarantine: number[] | null = null;
  let plague: number[] | null = null;
  for (const p of state.people) {
    const until = p.away?.untilDay;
    if (until === undefined || until > day) continue;
    const kind = p.away!.kind;
    if (!closed && carriesPlague(p.away!.plagueUntil, day)) (plague ??= []).push(p.id);
    if (closed && QUARANTINE_ON_RETURN.has(kind)) {
      // k zavřené vsi – za vsí, návrat do kroniky až po karanténě
      delete p.away;
      (quarantine ??= []).push(p.id);
      continue;
    }
    if (kind === 'campaign') {
      const who = chroniclePerson(state, p, day);
      (p.away!.deserted ? campaign.deserted : campaign.home).push(who);
      delete p.away;
      continue;
    }
    back ??= new Map();
    back.set(kind, (back.get(kind) ?? 0) + 1);
    delete p.away;
  }
  if (quarantine) quarantineReturn(state, day, quarantine);
  const events: ChronicleEvent[] = [];
  for (const kind of AWAY_KINDS) {
    if (kind === 'campaign') {
      for (const deserted of [false, true]) {
        const who = deserted ? campaign.deserted : campaign.home;
        if (who.length === 0) continue;
        events.push({
          day,
          kind: 'people-back',
          away: kind,
          people: who.length,
          who,
          ...(deserted ? { deserted: true as const } : {}),
        });
      }
      continue;
    }
    const people = back?.get(kind);
    if (people !== undefined) events.push({ day, kind: 'people-back', away: kind, people });
  }
  if (plague) events.push(...bringPlagueHome(state, day, plague, 'guests'));
  return events;
}

/**
 * Hosté přišli (mutuje stav – událost schránky `guests-arrive`): přidají se ti, kdo ještě neodešli
 * (`untilDay` po dni `day`) a ve vsi už nejsou (stejný odkaz a druh). Vstupní pole nemění.
 */
export function hostGuests(state: VillageState, day: number, guests: readonly Guest[]): void {
  const key = (g: Guest): string => `${g.kind}:${g.ref.villageId}:${g.ref.personId}`;
  const present = new Set((state.guests ?? []).map(key));
  const arriving = guests.filter((g) => g.untilDay > day && !present.has(key(g)));
  if (arriving.length === 0) return;
  state.guests = [...(state.guests ?? []), ...arriving.map((g) => structuredClone(g))];
}

/**
 * Hosté `refs` druhu `kind` ves opustí hned (mutuje stav – odvolaná ochrana); neznámí se přeskočí.
 * S dnem `day` hostitel ohlásí domovské vsi, kdo z nich nese mor (`guestsLeavePlague` – plán nákaz
 * 2026-12-04, Úloha 9).
 */
export function dismissGuests(
  state: VillageState,
  kind: AwayKind,
  refs: readonly { villageId: string; personId: number }[],
  day?: number,
): void {
  if (state.guests === undefined) return;
  const gone = new Set(refs.map((r) => `${r.villageId}:${r.personId}`));
  const leaves = (g: Guest): boolean =>
    g.kind === kind && gone.has(`${g.ref.villageId}:${g.ref.personId}`);
  if (day !== undefined) {
    guestsLeavePlague(state, day, state.guests.filter(leaves));
    guestsLeaveTidings(state, day, state.guests.filter(leaves));
  }
  const staying = state.guests.filter((g) => !leaves(g));
  if (staying.length === 0) delete state.guests;
  else state.guests = staying;
}

/**
 * Hosté `leaving` dnes odcházejí (mutuje stav – `returnHome`, odvolaná ochrana; news.md – Pravidla 2,
 * hosté na robotě či službě): odnesou zprávy hostitele (`tidingsToCarry` v den odchodu) – do
 * odchozí schránky domovské vsi zpráva `tidings` (zdroj `guests`) na den jejich návratu (`day` +
 * `Guest.returnDays`; po domovských vsích a dnech návratu, `ref` `guests-tidings:<den>:<ves>:<id
 * lidí>`). Pošta k nim přidá mor hostitele a stopy přepadení na cestě. Host bez `returnDays` ani
 * hostitel mimo zprávy nic.
 */
export function guestsLeaveTidings(
  state: VillageState,
  day: number,
  leaving: readonly Guest[],
): void {
  if (state.tidings === undefined) return;
  const groups = new Map<string, { villageId: string; back: number; ids: number[] }>();
  for (const guest of leaving) {
    if (guest.returnDays === undefined) continue;
    const back = day + guest.returnDays;
    const key = `${guest.ref.villageId}:${back}`;
    const group = groups.get(key) ?? { villageId: guest.ref.villageId, back, ids: [] };
    group.ids.push(guest.ref.personId);
    groups.set(key, group);
  }
  if (groups.size === 0) return;
  const tidings = tidingsToCarry(state, day);
  const outbox = (state.outbox ??= []);
  for (const { villageId, back, ids } of groups.values()) {
    const personIds = [...new Set(ids)].sort((a, b) => a - b);
    outbox.push({
      villageId,
      day: back,
      ref: `guests-tidings:${day}:${villageId}:${personIds.join(',')}`,
      body: { kind: 'tidings', tidings: structuredClone(tidings), source: 'guests' },
      departDay: day,
    });
  }
}

/**
 * Lidé pryč s odkazem `refId` bez dne návratu (ochrana do odvolání) se vrátí na začátku dne
 * `untilDay` (mutuje stav; `returnHome`). Kdo den návratu už má, zůstane u něj. S `personIds`
 * (výprava – návrat po hloučcích, expeditions.md) jen tito lidé, ostatní se stejným `refId` zůstávají.
 * `leftHostDay` – den propuštění: kdo byl u hostitele (`away.atHostFrom`), od něj jí cestou domů
 * ze zásob domova (`atHostUntil`; plán 2026-12-05-travel-tempo – Otázka 3).
 */
export function endAway(
  state: VillageState,
  refId: string,
  untilDay: number,
  personIds?: readonly number[],
  deserted?: true,
  leftHostDay?: number,
): void {
  const only = personIds === undefined ? undefined : new Set(personIds);
  for (const p of state.people) {
    if (only && !only.has(p.id)) continue;
    if (p.away?.refId === refId && p.away.untilDay === undefined) {
      p.away.untilDay = untilDay;
      if (deserted) p.away.deserted = true;
      if (leftHostDay !== undefined && p.away.atHostFrom !== undefined) {
        p.away.atHostUntil = leftHostDay;
      }
    }
  }
}

/**
 * Koho ves na robotu pošle (vassalage.md – Lidé a robota: „dospělí od 16 let, které ves nejméně
 * postrádá, ne muži rodu“), v pořadí výběru: dospělí od 16 let, kteří dnes pracují (ne zranění, ne
 * už pryč), mimo dvorec vojvody, ne muži rodu ani jejich ženy. Návrh Clauda: po kolech – v každém
 * kole nejvýš jeden z domu, napřed z domů s nejvíc pracujícími dospělými (při shodě nižší id),
 * v domě napřed svobodní, pak nejmladší; dům si vždy nechá aspoň jednoho pracujícího dospělého.
 * Stav nemění.
 */
export function corveeWorkers(state: VillageState, day: number): Person[] {
  const manor = villageManorId(state);
  const line = isDynastyTracked(state) ? new Set(lineMen(state).map((p) => p.id)) : new Set();
  const kept = (p: Person): boolean =>
    line.has(p.id) || (p.spouseId !== undefined && line.has(p.spouseId));
  const working = new Map<number, Person[]>();
  for (const p of state.people) {
    if (p.dwellingId === manor || laborPerDay(p, day) <= 0) continue;
    const list = working.get(p.dwellingId) ?? [];
    list.push(p);
    working.set(p.dwellingId, list);
  }
  const homes = [...working.entries()]
    .map(([dwellingId, adults]) => ({
      dwellingId,
      adults: adults.length,
      candidates: adults
        .filter((p) => !kept(p) && ageYears(p.bornDay, day) >= VASSALAGE.corvee.fromAge)
        .sort(
          (a, b) =>
            Number(a.spouseId !== undefined) - Number(b.spouseId !== undefined) ||
            b.bornDay - a.bornDay ||
            a.id - b.id,
        ),
    }))
    .sort((a, b) => b.adults - a.adults || a.dwellingId - b.dwellingId);
  const out: Person[] = [];
  for (let round = 0; ; round++) {
    let took = false;
    for (const home of homes) {
      // doma zůstane aspoň jeden pracující dospělý
      if (round < home.candidates.length && home.adults - round > 1) {
        out.push(home.candidates[round]!);
        took = true;
      }
    }
    if (!took) return out;
  }
}

/**
 * Rozdělení `laborDays` člověkodní mezi lidi (návrh Clauda): tolik lidí, aby nikdo nepracoval víc
 * než `VASSALAGE.corvee.maxStintDays` dní (nejvýš `hands` – kolik jich ves může poslat; pak déle),
 * dny rovným dílem, zbytek po dni prvním. Součet je vždy přesně `laborDays` (bez lidí prázdné).
 */
export function corveeStints(laborDays: number, hands: number): number[] {
  const total = Math.max(0, Math.floor(laborDays));
  if (total === 0 || hands <= 0) return [];
  const people = Math.min(hands, Math.ceil(total / VASSALAGE.corvee.maxStintDays));
  const base = Math.floor(total / people);
  const extra = total - base * people;
  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Ves nemá koho (nebo tolik lidí) na robotu poslat. */
export const CORVEE_NO_HANDS = 'Ves nemá tolik lidí na robotu.';

/** Vstup odeslání roboty: kolik člověkodní, kam a jak daleko (dní cesty tam). */
export interface CorveeInput {
  laborDays: number;
  /** Dní cesty do hostitelské vsi – do dní roboty se nepočítají. */
  travelDays: number;
  /**
   * Dní cesty zpět s odchodem od pána v den `fromDay` (sníh – travel.md, Pravidla 1; `returnLegDays`);
   * chybí = `travelDays`.
   */
  returnDays?: (fromDay: number) => number;
  homeVillageId: string;
  hostVillageId: string;
  hostName: string;
  /** Odkaz na důvod (dialog Odvody a ves) – podle něj se pozná už odeslaná robota. */
  refId: string;
}

/** Hosté, které už odeslaná robota `refId` (ve stavu domovské vsi) dává hostiteli. */
export function corveeGuests(state: VillageState, input: CorveeInput): Guest[] {
  return state.people
    .filter((p) => p.away?.refId === input.refId && p.away.untilDay !== undefined)
    .map((p) => {
      const untilDay = p.away!.atHostUntil ?? p.away!.untilDay! - input.travelDays;
      return {
        ref: { villageId: input.homeVillageId, personId: p.id },
        kind: p.away!.kind,
        untilDay,
        adult: true as const,
        returnDays: p.away!.untilDay! - untilDay,
      };
    });
}

/**
 * Pošle lidi na robotu do pánovy vsi (vassalage.md – Lidé a robota) po dni `day` (ves je spočítaná
 * do `day`): vybere lidi (`corveeWorkers`), rozdělí dny (`corveeStints`) a pošle je pryč
 * (`sendAway`). Kdo odpracuje `d` dní, je u pána od dne `day + travelDays` do `day + travelDays + d`
 * (host; `away.atHostFrom` / `atHostUntil` – ve dnech cesty jí doma) a doma zase po cestě zpět
 * (`returnDays` od konce u pána – v zimě sněhem; bez ní `day + 2 × travelDays + d`) – cesta se do
 * dní nepočítá. Vrací novou ves
 * (vstupní stav nemění) a hosty pro hostitele (`guests-arrive`). Bez koho poslat → `ok: false`.
 */
export function dispatchCorvee(
  state: VillageState,
  day: number,
  input: CorveeInput,
): { ok: true; state: VillageState; guests: Guest[] } | { ok: false; reason: string } {
  const workers = corveeWorkers(state, day);
  const stints = corveeStints(input.laborDays, workers.length);
  if (stints.length === 0) {
    return input.laborDays > 0
      ? { ok: false, reason: CORVEE_NO_HANDS }
      : { ok: true, state, guests: [] };
  }
  if (stints[0]! > VASSALAGE.corvee.maxDaysPerPerson) return { ok: false, reason: CORVEE_NO_HANDS };
  const next = cloneState(state);
  const guests: Guest[] = [];
  let lastHome = day;
  stints.forEach((days, i) => {
    const person = workers[i]!;
    const hostUntil = day + input.travelDays + days;
    const homeUntil = hostUntil + (input.returnDays?.(hostUntil) ?? input.travelDays);
    lastHome = Math.max(lastHome, homeUntil);
    sendAway(next, day, [person.id], {
      kind: 'labor',
      untilDay: homeUntil,
      hostVillageId: input.hostVillageId,
      refId: input.refId,
      // na cestě tam i zpět jí ze zásob domova (Otázka 3 plánu cest)
      atHostFrom: day + input.travelDays,
      atHostUntil: hostUntil,
    });
    guests.push({
      ref: { villageId: input.homeVillageId, personId: person.id },
      kind: 'labor',
      untilDay: hostUntil,
      adult: true,
      returnDays: homeUntil - hostUntil,
    });
  });
  next.chronicle.push({
    day,
    kind: 'people-away',
    away: 'labor',
    people: guests.length,
    villageName: input.hostName,
    untilDay: lastHome,
  });
  return { ok: true, state: next, guests };
}
