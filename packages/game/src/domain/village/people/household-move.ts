// Nastěhování domácnosti do obydlí v téže vsi (village-conquest.md – Odzbrojit a nastěhovat se).
// Samostatný modul vedle `move-in.ts`: ten zakládá novou domácnost (`household-founded`), tady se
// celá stávající domácnost přesune do jiného domu (`moved-in`).
import { isDisused } from '../buildings/disused';
import type { ChronicleEvent, Person, VillageState } from '../types';
import { occupants } from './people';
import { ARRIVAL_HOME } from './transfer-people';

/** Domácnost člověka – lidé se stejným `dwellingId` (i on), v pořadí id; člověk není – []. */
export function householdOf(state: Pick<VillageState, 'people'>, personId: number): Person[] {
  const person = state.people.find((p) => p.id === personId);
  if (person === undefined) return [];
  // příchozí bez domu nejsou jedna domácnost – za sebe je jen on
  if (person.dwellingId === ARRIVAL_HOME) return [person];
  return occupants(state as VillageState, person.dwellingId);
}

/** Stojí obydlí `dwellingId` a není opuštěné (`isDisused`)? */
export function dwellingStands(
  state: Pick<VillageState, 'dwellings'>,
  dwellingId: number,
): boolean {
  return state.dwellings.some((d) => d.id === dwellingId && !isDisused(d));
}

/**
 * Nastěhování v téže vsi (mutuje): celá domácnost člověka `personId` do obydlí `dwellingId`, i ti,
 * kdo jsou pryč (id se nemění). Místo ověřila výprava v den vstupu – rodina jde i do plného domu
 * (Martin 13. 12. 2026: „jediný požadavek je, aby v domě bylo místo“ – platí pro nastěhovaného).
 * Obydlí nestojí, člověk není, nebo už v něm bydlí – nic, []. Vrací zápisy kroniky.
 */
export function moveHouseholdInto(
  state: VillageState,
  day: number,
  personId: number,
  dwellingId: number,
): ChronicleEvent[] {
  const mover = state.people.find((p) => p.id === personId);
  if (mover === undefined || mover.dwellingId === dwellingId) return [];
  if (!dwellingStands(state, dwellingId)) return [];
  const household = householdOf(state, personId);
  for (const p of household) p.dwellingId = dwellingId;
  return [
    {
      day,
      kind: 'moved-in',
      people: household.length,
      ...(mover.name === undefined ? {} : { name: mover.name }),
      ...(mover.name !== undefined && mover.sex === 'female' ? { female: true as const } : {}),
    },
  ];
}
