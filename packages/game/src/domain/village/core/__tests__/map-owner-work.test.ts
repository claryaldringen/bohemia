import { describe, expect, it } from 'vitest';
import { advanceVillage } from '../simulate';
import { ownsOnMap } from '../map-owner';
import { GUEST_ID, pairOf } from './co-village-fixtures';
import { moveGrainFromCoveredPits } from '../../fields/grain-pit-site';
import { hayFedOxen, oxPens, trainedOxen, villageOxen } from '../../livestock/oxen';
import { penCapacity, penOccupancy } from '../../livestock/pens';
import { addLogs, pileLogs, takeLogs } from '../../forest/wood';
import { addStone, stoneOnHand, takeStone } from '../../fortification/state/stone';
import type { Construction, Pen, VillageState } from '../../types';

/** Rozestavěné obydlí hostu (bez značky) – druhá ves na něm nesmí pracovat. */
function hostSite(state: VillageState): Construction {
  const site: Construction = {
    id: state.nextId++,
    kind: 'dwelling',
    startedDay: state.lastDay,
    cost: 500,
    done: 10,
    dwellingType: 'zemnice',
    position: { x: -80, z: 0, rotation: 0 },
    dwellingId: null,
    fieldId: null,
  };
  state.constructions.push(site);
  return site;
}

const hostPen = (state: VillageState): Pen => {
  const pen: Pen = {
    id: state.nextId++,
    species: 'cattle',
    cell: { x: 1, y: 1 },
    x: -90,
    z: 10,
    builtDay: state.lastDay - 100,
  };
  state.pens = [...(state.pens ?? []), pen];
  return pen;
};

describe('vlastník věcí na sdílené mapě – práce, chátrání, přestavby, ohrady, hromady', () => {
  it('druhá ves nepracuje na staveništi hostu', () => {
    const { guest } = pairOf();
    const site = hostSite(guest);
    // vlastní staveniště druhé vsi práci dostane – test tedy není prázdný
    const own = hostSite(guest);
    own.villageId = GUEST_ID;
    own.position = { x: 80, z: 0, rotation: 0 };
    const next = advanceVillage(guest, guest.lastDay + 200, null);
    expect(next.constructions.find((c) => c.id === own.id)!.done).toBeGreaterThan(own.done);
    expect(next.constructions.find((c) => c.id === site.id)!.done).toBe(site.done);
  });

  it('prázdné obydlí hostu ve druhé vsi nechátrá', () => {
    const { guest } = pairOf();
    const foreign = guest.dwellings.filter((d) => d.villageId === undefined);
    expect(foreign.length).toBeGreaterThan(0);
    const next = advanceVillage(guest, guest.lastDay + 30, null);
    for (const d of foreign) {
      expect(next.dwellings.find((x) => x.id === d.id)!.condition).toBe(d.condition);
    }
  });

  it('o přestavbě obydlí rozhoduje jen jeho ves', () => {
    const { guest } = pairOf();
    const foreign = guest.dwellings.filter((d) => d.villageId === undefined);
    for (const d of foreign) d.builtDay = guest.lastDay - 365 * 200;
    const next = advanceVillage(guest, guest.lastDay + 1, null);
    const rebuilds = next.constructions.filter(
      (c) => c.kind === 'rebuild' && foreign.some((d) => d.id === c.dwellingId),
    );
    expect(rebuilds.length).toBe(0);
  });

  it('dokončená stavba druhé vsi předá značku obydlí', () => {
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
    const before = guest.nextId;
    const next = advanceVillage(guest, guest.lastDay + 1, null);
    const built = next.dwellings.filter((d) => d.id >= before);
    expect(built.length).toBeGreaterThan(0);
    expect(built.every((d) => d.villageId === GUEST_ID)).toBe(true);
  });

  it('stáda druhé vsi nespí v ohradě hostu', () => {
    const { guest } = pairOf();
    const pen = hostPen(guest);
    expect(ownsOnMap(guest, pen)).toBe(false);
    expect(penCapacity(guest).cow).toBe(0);
    expect([...penOccupancy(guest).keys()]).not.toContain(pen.id);
    const own = pairOf().host;
    expect(ownsOnMap(own, hostPen(own))).toBe(true);
    expect(penCapacity(own).cow).toBeGreaterThan(0);
  });

  it('druhá ves nepočítá, nekrmí ani nepase voly hostu', () => {
    const { host, guest } = pairOf();
    const pen: Pen = {
      id: guest.nextId++,
      species: 'team',
      cell: { x: 1, y: 1 },
      x: -90,
      z: 10,
      builtDay: guest.lastDay - 100,
      oxen: [{ trainedDay: guest.lastDay - 50 }, { trainedDay: guest.lastDay + 400 }],
    };
    guest.pens = [pen];
    host.pens = [structuredClone(pen)];
    expect(villageOxen(host)).toBe(2);
    expect(trainedOxen(host, host.lastDay)).toBe(1);
    expect(hayFedOxen(host)).toBe(2);
    expect(villageOxen(guest)).toBe(0);
    expect(trainedOxen(guest, guest.lastDay)).toBe(0);
    expect(hayFedOxen(guest)).toBe(0);
    expect(oxPens(guest)).toHaveLength(0);
  });

  it('hromady klád a kamene hostu druhá ves nebere ani nezvětšuje', () => {
    const { guest } = pairOf();
    guest.logStacks = [{ id: guest.nextId++, fieldId: 0, x: 0, z: 0, logs: 50 }];
    guest.stoneStacks = [{ id: 1, x: 0, z: 0, m3: 5 }];
    guest.nextStoneStackId = 2;
    guest.woodLogs = 10;
    delete guest.stoneM3;
    // klády hostu se nepočítají do hromad druhé vsi
    expect(pileLogs(guest)).toBe(10);
    expect(takeLogs(guest, 5)).toBe(5);
    expect(guest.logStacks[0]!.logs).toBe(50);
    addLogs(guest, 4, { x: 0, z: 0 });
    expect(guest.logStacks[0]!.logs).toBe(50);
    expect(guest.logStacks[1]!.villageId).toBe(GUEST_ID);
    // kámen
    expect(stoneOnHand(guest)).toBe(0);
    addStone(guest, 2, { x: 0, z: 0 });
    takeStone(guest, 1, { x: 0, z: 0 });
    expect(guest.stoneStacks[0]!.m3).toBe(5);
    expect(guest.stoneStacks[1]!.villageId).toBe(GUEST_ID);
    expect(guest.stoneStacks[1]!.m3).toBe(1);
  });

  it('stavba druhé vsi na jámě hostu: zrno dostane host', () => {
    const { host, guest } = pairOf();
    const id = guest.nextId++;
    host.nextId = guest.nextId;
    guest.dwellings.push({
      ...structuredClone(guest.dwellings.find((d) => d.villageId === GUEST_ID)!),
      id,
      position: { x: 200, z: 200, rotation: 0 },
      villageId: GUEST_ID,
    });
    host.dwellings.push(structuredClone(guest.dwellings.at(-1)!));
    const pit = (n: number, x: number, state: 'sealed' | 'empty', kg: number) => ({
      id: 9000 + n,
      x,
      z: x === 200 ? 200 : 900,
      capacityKg: 1000,
      grainKg: kg,
      state,
      dugDay: host.lastDay - 10,
      ...(state === 'sealed' ? { filledDay: host.lastDay - 5 } : {}),
    });
    host.grainPits = [pit(1, 200, 'sealed', 400), pit(2, 800, 'empty', 0)];
    moveGrainFromCoveredPits(host, host.lastDay, null);
    expect(host.grainPits.map((p) => p.id)).toEqual([9002]);
    expect(host.grainPits[0]!.grainKg).toBe(400);
    // totéž stavba druhé vsi (staveniště obydlí), ne jen hotové obydlí
    host.constructions.push({
      id: host.nextId++,
      kind: 'dwelling',
      startedDay: host.lastDay,
      cost: 100,
      done: 1,
      dwellingType: 'zemnice',
      position: { x: 800, z: 900, rotation: 0 },
      dwellingId: null,
      fieldId: null,
      villageId: GUEST_ID,
    });
    host.grainPits.push(pit(3, 100, 'empty', 0));
    moveGrainFromCoveredPits(host, host.lastDay, null);
    expect(host.grainPits.map((p) => p.id)).toEqual([9003]);
    expect(host.grainPits[0]!.grainKg).toBe(400);
  });
});
