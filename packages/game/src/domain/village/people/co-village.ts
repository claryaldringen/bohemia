import { cloneState } from '../core/clone';
import { mapPart, withMapPart } from '../core/map-share';
import { herdRecord } from '../livestock/livestock';
import { newSteward } from '../steward/steward-state';
import type { Person, VillageState } from '../types';
import { isLineMan } from './dynasty';
import { householdOf, settleHousehold, takeHouseholdShare } from './household-move';
import { removePeople } from './kinship';
import type { MovingHousehold } from './household-move';

/** Vstup `carveCoVillage`. */
export interface CoVillageInput {
  hostVillageId: string;
  guestVillageId: string;
  /** Člen domácnosti hostu, která odejde i se svým obydlím (ne muž rodu ani šlechtic). */
  personId: number;
  /** Seed druhé vsi (náhoda jejích dnů). */
  seed: number;
}

/**
 * Vývojová druhá ves na mapě hostu (docs/code/village-core.md – Dvě vsi na jedné mapě; Rozhodnutí 8
 * plánu fáze 2 – návrh Clauda): domácnost `personId` bydlí sama v jednom obydlí a odejde z hostu
 * i s ním – obydlí dostane značku druhé vsi, rodina přijde poštou `household-arrives` jako ve fázi 1
 * (nová id z čítače mapy – id lidí jsou na mapě jedinečná) a vezme si poměrný díl zásob a stád.
 * Host musí být dopočítaný (den = `host.lastDay`); vstup se nemění. Obě vsi dostanou `mapShare`
 * a po přesunu mají stejnou mapu.
 */
export function carveCoVillage(
  host: VillageState,
  input: CoVillageInput,
): { host: VillageState; guest: VillageState } {
  const day = host.lastDay;
  const leaving = cloneState(host);
  const leavers = householdOf(leaving, input.personId);
  const first = leavers[0];
  if (first === undefined) throw new Error(`Člověk ${input.personId} ve vsi hostu není.`);
  if (leavers.some((p) => isLineMan(p) || p.noble !== undefined)) {
    throw new Error('Z hostu nesmí odejít muž rodu ani šlechtic.');
  }
  const dwellingId = first.dwellingId;
  const dwelling = leaving.dwellings.find((d) => d.id === dwellingId);
  if (dwelling === undefined) throw new Error(`Obydlí ${dwellingId} ve vsi hostu není.`);
  if (leaving.people.some((p) => p.dwellingId === dwellingId && !leavers.includes(p))) {
    throw new Error('Domácnost nebydlí sama v obydlí.');
  }
  if (leavers.some((p) => p.away !== undefined)) throw new Error('Člen domácnosti je pryč.');
  dwelling.villageId = input.guestVillageId;

  // rodina si vezme díl zásob a stád a odejde (jako `applyMoveOut`)
  const share = takeHouseholdShare(leaving, leavers, day);
  const ids = new Set(leavers.map((p) => p.id));
  const people: Person[] = leavers.map((p) => {
    const copy = structuredClone(p);
    if (copy.spouseId !== undefined && !ids.has(copy.spouseId)) delete copy.spouseId;
    return copy;
  });
  removePeople(leaving, ids);
  const household: MovingHousehold = { moverId: first.id, people, ...share };

  // druhá ves: prázdná vlastní část s mapou hostu (klíče mapy v pořadí hostu)
  const blank: VillageState = {
    seed: input.seed,
    foundedDay: day,
    lastDay: day,
    nextId: leaving.nextId,
    people: [],
    dwellings: [],
    fields: [],
    parts: [],
    constructions: [],
    season: null,
    threshingSeason: null,
    storesKg: 0,
    hungry: false,
    commonLaborHistory: [],
    chronicle: [],
    manorId: null,
    steward: newSteward(day, true),
  };
  const merged = withMapPart(blank, mapPart(leaving)) as unknown as Record<string, unknown>;
  // klíče druhé vsi v pořadí hostu: mapa obou vsí pak vyjde i v `JSON.stringify` stejně (otisk)
  const ordered: Record<string, unknown> = {};
  for (const key of Object.keys(leaving)) if (key in merged) ordered[key] = merged[key];
  for (const key of Object.keys(merged)) if (!(key in ordered)) ordered[key] = merged[key];
  const guest = ordered as unknown as VillageState;
  guest.mapShare = { villageId: input.guestVillageId, host: false };
  // vlastní kurzor provozu cest druhé vsi: sdílený `settledDay` už mohl host posunout, bez
  // vlastního by jí první úsek provozu propadl (paths/village.ts – `visitsDay`)
  if (guest.roads?.settledDay !== undefined) guest.roads.visitsDay = guest.roads.settledDay;
  // dobytek je z mapy jen `land`; stáda druhé vsi začínají prázdná (rodina si je přiveze poštou)
  if (guest.livestock !== undefined && guest.livestock.herds === undefined) {
    guest.livestock.herds = herdRecord(() => 0);
    guest.livestock.young = herdRecord(() => 0);
  }
  settleHousehold(guest, day, {
    kind: 'household-arrives',
    key: `co-village:${input.guestVillageId}`,
    household,
    dwellingId,
    fromVillageId: input.hostVillageId,
  });
  // čítač id a ostatní mapa jsou po příchodu rodiny jen v druhé vsi – host je přebere
  const hostAfter = withMapPart(leaving, mapPart(guest));
  hostAfter.mapShare = { villageId: input.hostVillageId, host: true };
  return { host: hostAfter, guest };
}

/**
 * Člen domácnosti, která smí odejít do druhé vsi (`carveCoVillage`): bydlí sama v jednom obydlí,
 * bez muže rodu, šlechtice a lidí pryč; poslední takový (nejnovější obydlí). Žádná – null.
 */
export function carvablePersonOf(host: VillageState): number | null {
  for (const p of [...host.people].reverse()) {
    const house = householdOf(host, p.id);
    const alone = host.people.filter((q) => q.dwellingId === p.dwellingId).length === house.length;
    if (
      alone &&
      !house.some((q) => isLineMan(q) || q.noble !== undefined || q.away !== undefined)
    ) {
      return p.id;
    }
  }
  return null;
}
