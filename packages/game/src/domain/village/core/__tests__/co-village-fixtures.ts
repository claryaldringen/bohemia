import { carveCoVillage } from '../../people/co-village';
import { householdOf } from '../../people/household-move';
import { isLineMan } from '../../people/dynasty';
import type { VillageState } from '../../types';
import { advanceVillage } from '../simulate';
import { at, found } from './simulate-fixtures';

export const HOST_ID = 'h';
export const GUEST_ID = 'g';

/**
 * Stav hostu před rozdělením: ves založená 1. 3. 503 dopočtená do 1. 9. 505 bez krajiny. Bez
 * krajiny ves nestaví, proto dostane druhé obydlí s dvěma svobodnými (lidé 4 a 5) ručně.
 */
export function pairSource(): VillageState {
  const state = advanceVillage(found(at(503, 3, 1)), at(505, 9, 1), null);
  const home = state.dwellings[0]!;
  const second = {
    ...structuredClone(home),
    id: state.nextId++,
    position: { x: 30, z: 0, rotation: 0 },
  };
  state.dwellings.push(second);
  for (const p of state.people) if (p.id === 4 || p.id === 5) p.dwellingId = second.id;
  return state;
}

/** Poslední člověk (nejnovější obydlí), jehož domácnost bydlí sama v obydlí a nemá muže rodu ani šlechtice. */
export function carvablePerson(host: VillageState): number {
  for (const p of [...host.people].reverse()) {
    const house = householdOf(host, p.id);
    const alone = host.people.filter((q) => q.dwellingId === p.dwellingId).length === house.length;
    if (alone && !house.some((q) => isLineMan(q) || q.noble !== undefined)) return p.id;
  }
  throw new Error('Ve vsi není domácnost k odchodu.');
}

/** Dvojice vsí na jedné mapě: host (`h`) a druhá ves (`g`) z jeho první vhodné domácnosti. */
export function pairOf(state: VillageState = pairSource()): {
  host: VillageState;
  guest: VillageState;
} {
  return carveCoVillage(state, {
    hostVillageId: HOST_ID,
    guestVillageId: GUEST_ID,
    personId: carvablePerson(state),
    seed: 777,
  });
}
