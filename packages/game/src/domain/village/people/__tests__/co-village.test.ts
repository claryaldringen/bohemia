import { describe, expect, it } from 'vitest';
import { advanceVillage } from '../../core/simulate';
import { ownsOnMap } from '../../core/map-owner';
import { mapPart } from '../../core/map-share';
import {
  carvablePerson,
  GUEST_ID,
  HOST_ID,
  pairOf,
  pairSource,
} from '../../core/__tests__/co-village-fixtures';
import { carveCoVillage } from '../co-village';
import { displacedCount, freePlaces, housingPlaces } from '../displaced';
import { availableSettlers } from '../households';
import { hostDwellingId } from '../lodge';
import { villageManorId } from '../manor';
import { newcomerHome } from '../../trade/people-trade';
import type { Dwelling, VillageState } from '../../types';

const emptyHostDwelling = (state: VillageState): Dwelling => {
  const d: Dwelling = {
    ...structuredClone(state.dwellings[0]!),
    id: state.nextId++,
    position: { x: -40, z: 0, rotation: 0 },
  };
  delete d.villageId;
  state.dwellings.push(d);
  return d;
};

describe('carveCoVillage', () => {
  it('stavba druhé vsi předá značku dostavěnému obydlí', () => {
    const { guest } = pairOf();
    const id = guest.nextId++;
    guest.constructions.push({
      id,
      kind: 'dwelling',
      startedDay: guest.lastDay,
      cost: 1,
      done: 1,
      dwellingType: 'zemnice',
      position: { x: 60, z: 0, rotation: 0 },
      dwellingId: null,
      fieldId: null,
      villageId: GUEST_ID,
    });
    const next = advanceVillage(guest, guest.lastDay + 1, null);
    const built = next.dwellings.find((d) => d.builtDay === guest.lastDay + 1);
    expect(built?.villageId).toBe(GUEST_ID);
  });

  it('stavba, kterou druhá ves založí během dne, skončí den s její značkou', () => {
    const { guest } = pairOf();
    // obydlí druhé vsi dožilo – obyvatelé ho ten den začnou přestavovat (`decideRebuilds`)
    const home = guest.dwellings.find((d) => d.villageId === GUEST_ID)!;
    home.builtDay = guest.lastDay - 365 * 200;
    const idsBefore = guest.nextId;
    const next = advanceVillage(guest, guest.lastDay + 1, null);
    const started = next.constructions.filter((c) => c.id >= idsBefore);
    expect(started.length).toBeGreaterThan(0);
    for (const c of started) expect(c.villageId).toBe(GUEST_ID);
    // host totéž nezaznamená
    const hostSide = pairOf().host;
    const hostHome = hostSide.dwellings.find((d) => d.villageId === undefined)!;
    hostHome.builtDay = hostSide.lastDay - 365 * 200;
    const hostRun = advanceVillage(hostSide, hostSide.lastDay + 1, null);
    expect(hostRun.constructions.length).toBeGreaterThan(0);
    for (const c of hostRun.constructions) expect(c.villageId).toBeUndefined();
  });

  it('druhá ves dostane domácnost s jejím obydlím a mapu hostu', () => {
    const before = pairSource();
    const { host, guest } = pairOf(before);
    expect(host.people.length + guest.people.length).toBe(before.people.length);
    expect(guest.people.length).toBeGreaterThan(0);
    expect(host.people.length).toBeGreaterThan(0);
    expect(JSON.stringify(mapPart(host))).toBe(JSON.stringify(mapPart(guest)));
    const home = guest.dwellings.find((d) => d.id === guest.people[0]!.dwellingId)!;
    expect(home.villageId).toBe(GUEST_ID);
    expect(guest.grainPits).toBeUndefined();
    expect(host.mapShare).toEqual({ villageId: HOST_ID, host: true });
    expect(guest.mapShare).toEqual({ villageId: GUEST_ID, host: false });
    expect(guest.manorId).toBeNull();
    expect(guest.lastDay).toBe(before.lastDay);
  });

  it('vstup se nemění a zásoby se dělí poměrně', () => {
    const before = pairSource();
    const json = JSON.stringify(before);
    const { host, guest } = pairOf(before);
    expect(JSON.stringify(before)).toBe(json);
    expect(host.storesKg).toBeLessThan(before.storesKg);
    expect(guest.storesKg).toBeGreaterThan(0);
  });

  it('muž rodu a neexistující člověk = Error', () => {
    const before = pairSource();
    const input = { hostVillageId: 'h', guestVillageId: 'g', seed: 1 };
    const lineMan = before.people.find((p) => p.sex === 'male')!;
    lineMan.line = true;
    expect(() => carveCoVillage(before, { ...input, personId: lineMan.id })).toThrow();
    expect(() => carveCoVillage(before, { ...input, personId: 9999 })).toThrow();
    expect(carvablePerson(before)).toBeGreaterThan(0);
  });

  it('druhá ves se nenastěhuje do prázdného obydlí hostu', () => {
    const { guest } = pairOf();
    const empty = emptyHostDwelling(guest);
    const next = advanceVillage(guest, guest.lastDay + 1, null);
    for (const p of next.people) {
      const home = next.dwellings.find((d) => d.id === p.dwellingId)!;
      expect(ownsOnMap(next, home)).toBe(true);
    }
    expect(next.people.some((p) => p.dwellingId === empty.id)).toBe(false);
    expect(newcomerHome(guest, true)).not.toBe(empty.id);
    expect(newcomerHome(guest, false)).not.toBe(empty.id);
    expect(hostDwellingId(guest)).not.toBe(empty.id);
  });

  it('místa, volná místa a čekající rodiny počítají jen vlastní obydlí', () => {
    const { host, guest } = pairOf();
    const hostPlaces = housingPlaces(host);
    const guestPlaces = housingPlaces(guest);
    expect(hostPlaces + guestPlaces).toBe(housingPlaces({ dwellings: host.dwellings }));
    const withEmpty = guestWithEmptyHostHouse(guest);
    expect(housingPlaces(withEmpty)).toBe(guestPlaces);
    expect(freePlaces(withEmpty, -1)).toBe(freePlaces(guest, -1));
    expect(availableSettlers(withEmpty, withEmpty.lastDay)).toBe(
      availableSettlers(guest, guest.lastDay),
    );
    expect(displacedCount(withEmpty)).toBe(0);
  });

  it('ves bez dvorce bere za sídlo jen vlastní obydlí', () => {
    const { host, guest } = pairOf();
    const noManor: VillageState = { ...guest };
    delete noManor.manorId;
    const id = villageManorId(noManor);
    expect(
      ownsOnMap(
        guest,
        guest.dwellings.find((d) => d.id === id)!,
      ),
    ).toBe(true);
    const noHostManor: VillageState = { ...host };
    delete noHostManor.manorId;
    const hostId = villageManorId(noHostManor);
    expect(
      ownsOnMap(
        host,
        host.dwellings.find((d) => d.id === hostId)!,
      ),
    ).toBe(true);
    expect(hostId).not.toBe(id);
  });

  it('druhá ves dostane vlastní kurzor provozu cest ze sdíleného dne sčtu', () => {
    // cesty bez krajiny nevznikají – síť i sdílený den sčtu se doplní ručně
    const source = pairSource();
    source.roads = { settledDay: source.lastDay - 20 } as unknown as VillageState['roads'];
    const { host, guest } = pairOf(source);
    expect(host.roads?.visitsDay).toBeUndefined();
    expect(guest.roads?.settledDay).toBe(source.lastDay - 20);
    expect(guest.roads?.visitsDay).toBe(source.lastDay - 20);
  });

  it('host dál žije a dvojice po dni drží tytéž lidi', () => {
    const { host, guest } = pairOf();
    const day = host.lastDay + 1;
    expect(advanceVillage(host, day, null).people.length).toBe(host.people.length);
    expect(advanceVillage(guest, day, null).people.length).toBe(guest.people.length);
  });
});

function guestWithEmptyHostHouse(guest: VillageState): VillageState {
  const copy = structuredClone(guest);
  emptyHostDwelling(copy);
  return copy;
}
