import { dateOfDayIndex } from '../calendar';
import { isGrainHorse, villageHorses } from '../village/livestock/horses';
import { horsesOut } from '../village/livestock/horses-out';
import { isLineMan } from '../village/people/dynasty';
import { ageYears, isAway, isInjured } from '../village/people/people';
import type { Person, VillageState } from '../village/types';
import { ridingHorseOf } from './expedition-people';
import { WAR } from './rules-war';
import { lineManStrength } from './strength';

// Muži rodu schopní služby (vassalage.md – Svolání, Ochrana vojskem): kdo z rodu může jít se
// svoláním nebo na ochranu. Nábor dobrovolníků a nucených z tažení odpadl – do skupiny bere hráč,
// koho vybere (groups.md, bod 3).

/** Dospělý schopný služby: nepracuje jinde (není pryč), není zraněný, věk od 16 let. */
function fit(p: Person, day: number): boolean {
  return !isAway(p, day) && !isInjured(p, day) && ageYears(p.bornDay, day) >= WAR.army.minAge;
}

/** Muži rodu schopní služby (od 16 let, ne pryč, ne zranění). */
export function lineCandidates(state: Pick<VillageState, 'people'>, day: number): Person[] {
  return state.people.filter((p) => isLineMan(p) && p.noble === undefined && fit(p, day));
}

/**
 * Muži NPC rodu `houseId` schopní služby – povýšený a jeho synové (vassalage.md – Povýšení
 * vesničana: „jeho muži slouží ve válce“); od 16 let, ne pryč, ne zranění.
 */
export function nobleLineCandidates(
  state: Pick<VillageState, 'people'>,
  day: number,
  houseId: string,
): Person[] {
  return state.people.filter((p) => isLineMan(p) && p.noble?.houseId === houseId && fit(p, day));
}

// Svolání do roku 1350 – jezdci s doprovodem (groups.md – 12l; Martin 8. 12. 2026: „Ano, až někdy do
// roku 1350 počítejme pouze jezdce. Jezdec k sobě potřebuje alespoň jednoho muže, v ideálním
// a zároveň maximálním případě jich má 6, přičemž několik z nich může být rovněž na koních“).

/** Počítají se ve svolání ve dni `day` jezdci (do roku `WAR.summons.ridersUntilYear`), ne muži? */
export function countsRiders(day: number): boolean {
  return dateOfDayIndex(day).year < WAR.summons.ridersUntilYear;
}

/** Jezdci z mužů `men` – kdo má v ohradách vsi svého jezdeckého koně (`ridingHorseOf`). */
export function serviceRiders(state: VillageState, men: readonly Person[], day: number): Person[] {
  return men.filter((p) => ridingHorseOf(state, p.id, day) !== null);
}

/**
 * Kdo smí jít v doprovodu jezdců rodu `houseId` (null – rod vsi, jinak NPC rod; groups.md – 12l,
 * návrh Clauda): muži od 16 let, doma a zdraví (jako muži rodu schopní služby), mimo `skip`
 * (jezdci). Napřed muži toho rodu bez koně (nejzdatnější první), pak vesničané – napřed 16–44 let
 * (`WAR.army.villagerMaxAge`, jako posel), pak starší; při shodě nižší id. Muži jiného rodu ne.
 */
export function escortCandidates(
  state: Pick<VillageState, 'people'>,
  day: number,
  houseId: string | null,
  skip: ReadonlySet<number>,
): Person[] {
  const own = (p: Person): boolean =>
    houseId === null ? p.noble === undefined : p.noble?.houseId === houseId;
  const line: Person[] = [];
  const young: Person[] = [];
  const old: Person[] = [];
  for (const p of state.people) {
    if (p.sex !== 'male' || skip.has(p.id) || !fit(p, day)) continue;
    if (isLineMan(p)) {
      if (own(p)) line.push(p);
    } else if (p.noble === undefined) {
      (ageYears(p.bornDay, day) <= WAR.army.villagerMaxAge ? young : old).push(p);
    }
  }
  line.sort((a, b) => lineManStrength(b, null) - lineManStrength(a, null) || a.id - b.id);
  const byId = (a: Person, b: Person): number => a.id - b.id;
  return [...line, ...young.sort(byId), ...old.sort(byId)];
}

/** Jezdec a jeho doprovod (`riderEscorts`). */
export interface RiderEscort<R, P> {
  rider: R;
  escort: P[];
}

/**
 * Doprovod jezdců (groups.md – 12l; návrh Clauda): jezdci `riders` v pořadí, každý z doprovodu své
 * vsi (`pools` podle `villageOf`). Napřed každý jezdec jednoho muže – jezdec, na kterého nezbyl,
 * nejede a místo nedrží; jede nejvýš `limit` jezdců. Pak po kolech každý další, dokud nemají
 * `WAR.summons.escort.max` nebo doprovod vsi nedojde.
 */
export function riderEscorts<R, P>(
  riders: readonly R[],
  pools: ReadonlyMap<string, readonly P[]>,
  villageOf: (rider: R) => string,
  limit: number,
): RiderEscort<R, P>[] {
  const used = new Map<string, number>();
  const take = (rider: R): P | null => {
    const village = villageOf(rider);
    const pool = pools.get(village) ?? [];
    const n = used.get(village) ?? 0;
    if (n >= pool.length) return null;
    used.set(village, n + 1);
    return pool[n]!;
  };
  const out: RiderEscort<R, P>[] = [];
  for (const rider of riders) {
    if (out.length >= limit) break;
    // escort.min = 1: bez prvního muže jezdec nejede
    const first = take(rider);
    if (first !== null) out.push({ rider, escort: [first] });
  }
  for (let round = 1; round < WAR.summons.escort.max; round++) {
    let more = false;
    for (const entry of out) {
      if (entry.escort.length > round) continue;
      const next = take(entry.rider);
      if (next === null) continue;
      entry.escort.push(next);
      more = true;
    }
    if (!more) break;
  }
  return out;
}

/**
 * Volní jezdečtí koně vsi pro doprovod (groups.md – 12l: „několik z nich může být rovněž na
 * koních“; mutuje `Horse.riderId`): lidé `personIds` v pořadí (napřed první muž doprovodu každého
 * jezdce, pak druzí… – návrh Clauda), kdo svého koně nemá, dostane nejlépe vycvičeného volného
 * jezdeckého koně (samec od 3 let bez jezdce, ne venku). Kůň zůstane jeho, dokud je s výpravou
 * (`assignRiders`); po návratu je zase volný. Vrací id člověka → id koně, kterého dostal.
 */
export function mountEscort(
  state: VillageState,
  day: number,
  personIds: readonly number[],
): Map<number, number> {
  const out = horsesOut(state, day);
  const free = villageHorses(state)
    .filter((h) => h.riderId === undefined && isGrainHorse(h, day) && !out.has(h.id))
    .sort((a, b) => b.training - a.training || a.bornDay - b.bornDay || a.id - b.id);
  const given = new Map<number, number>();
  for (const id of personIds) {
    const horse = free[0];
    if (!horse) break;
    if (ridingHorseOf(state, id, day) !== null || given.has(id)) continue;
    horse.riderId = id;
    given.set(id, horse.id);
    free.shift();
  }
  return given;
}
