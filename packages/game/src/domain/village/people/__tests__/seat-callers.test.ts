import { describe, expect, it } from 'vitest';
import { journeyHome } from '../../../../application/expedition';
import { dayIndexOf } from '../../../calendar';
import { land } from '../../../war/__tests__/battle-fixtures';
import { foundVillage } from '../../core/actions';
import { dwellingGatePoint } from '../../paths/network-grid';
import { plotHousePosition } from '../../placement/placement-geometry';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import type { Dwelling, Position, VillageState } from '../../types';
import { currentLord, holdsManor } from '../dynasty';
import { villageCentre, villageGate } from '../departure';
import { lordFamily } from '../lord';
import { keepManor, villageManorId } from '../manor';
import { newcomerHome } from '../../trade/people-trade';

// Volající přešli na sídlo vsi (manor.md – Jeden dvorec): ves bez dvorce žije od domu vojvody.

const DAY = dayIndexOf({ year: 600, month: 10, day: 1 });
const HOME: Position = { x: -100, z: -20, rotation: 0 };
const CELL = { x: 0, y: 0 };
const landscape = land();

function village(): VillageState {
  return withBuiltFirstDwelling(
    foundVillage({ seed: 3, day: DAY, dwellingPosition: HOME, lord: {} }),
  );
}

function addDwelling(state: VillageState, builtDay: number, extra: Partial<Dwelling> = {}): number {
  const id = state.nextId++;
  state.dwellings.push({
    id,
    type: 'polozemnice',
    builtDay,
    condition: 1,
    position: { x: 40, z: 40, rotation: 0 },
    ...extra,
  });
  return id;
}

/** Ves s rodem, vojvodova domácnost v polozemnici s pozemkem, dvorec zanikl a není nahrazen. */
function withoutManor(): { s: VillageState; house: number } {
  const s = village();
  const plot = { cell: { x: 10, y: 10 }, variant: 'center' as const };
  const house = addDwelling(s, DAY - 10, {
    plot,
    position: { ...plotHousePosition(landscape, plot), rotation: 0 },
  });
  for (const p of s.people) p.dwellingId = house;
  s.dwellings = s.dwellings.filter((d) => d.id !== 1);
  keepManor(s);
  return { s, house };
}

function gateOf(s: VillageState, id: number): { x: number; z: number } {
  const d = s.dwellings.find((x) => x.id === id)!;
  const gate = dwellingGatePoint(landscape, {
    type: d.type,
    position: d.position,
    plot: d.plot!,
  });
  return { x: gate.x, z: gate.z };
}

describe('volající a sídlo vsi', () => {
  it('rodina vojvody cvičí u svého domu', () => {
    const { s, house } = withoutManor();
    const family = lordFamily(s, DAY);
    expect(family.lord?.id).toBe(currentLord(s)!.id);
    expect(family.trainees.map((p) => p.id)).toContain(currentLord(s)!.id);
    expect(family.trainees.every((p) => p.dwellingId === house)).toBe(true);
  });
  it('výprava vyjíždí od branky domu vojvody; bez vojvody od středu vsi', () => {
    const { s, house } = withoutManor();
    expect(villageGate(s, landscape)).toEqual(gateOf(s, house));
    expect(journeyHome(s, CELL, landscape)).toEqual(villageGate(s, landscape));
    s.dynasty = { ...s.dynasty!, lordId: null };
    expect(villageGate(s, landscape)).toEqual(villageCentre(s));
  });
  it('vojvoda drží svůj dům (svatba se přistěhuje k němu)', () => {
    const { s } = withoutManor();
    expect(holdsManor(s, currentLord(s)!, DAY)).toBe(true);
  });
  it('přišlá rodina do domu vojvody jen, když jinam nemůže', () => {
    const { s } = withoutManor();
    const other = addDwelling(s, DAY - 5);
    expect(newcomerHome(s, true)).toBe(other);
  });
  it('stojící dvorec – sídlo a výsledky jako dřív', () => {
    const s = village();
    const manor = villageManorId(s)!;
    const d = s.dwellings.find((x) => x.id === manor)!;
    const gate = dwellingGatePoint(landscape, {
      type: d.type,
      position: d.position,
      ...(d.plot ? { plot: d.plot } : {}),
    });
    expect(villageGate(s, landscape)).toEqual({ x: gate.x, z: gate.z });
    expect(lordFamily(s, DAY).lord?.dwellingId).toBe(manor);
  });
});
