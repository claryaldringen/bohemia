import { describe, expect, it } from 'vitest';
import { LOCUSTS, dayIndexOf, type VillageState } from '@bohemia/game';
import { sceneLocusts } from '../locust-view';

// Sarančata pro scénu (disasters.md – Sarančata, Ve scéně): jen stav dne.

type S = Pick<VillageState, 'locusts'>;
const day = (year: number, month: number, d: number): number => dayIndexOf({ year, month, day: d });

describe('sarančata ve scéně (sceneLocusts)', () => {
  it('bez sarančat nic', () => {
    expect(sceneLocusts({}, day(520, 8, 1))).toBeNull();
  });

  it('mrak jen v den sednutí; po dvou dnech sežraná úroda, před tím nic', () => {
    const landed = day(520, 8, 10);
    const state: S = { locusts: { firstYear: 520, landedDay: landed, share: 1 } };
    expect(sceneLocusts(state, landed - 1)).toBeNull();
    expect(sceneLocusts(state, landed)).toEqual({ swarm: { seed: landed }, eaten: 0 });
    expect(sceneLocusts(state, landed + 1)).toBeNull();
    expect(sceneLocusts(state, landed + LOCUSTS.eatDays)).toEqual({ eaten: LOCUSTS.loss.grain });
    // do konce roku zůstává, další rok ne (sežráno za loňska)
    expect(sceneLocusts(state, day(520, 12, 30))!.eaten).toBe(LOCUSTS.loss.grain);
    expect(sceneLocusts(state, day(521, 6, 1))).toBeNull();
  });

  it('podíl roje zmenšuje sežrané', () => {
    const landed = day(520, 8, 10);
    const view = sceneLocusts(
      { locusts: { firstYear: 520, landedDay: landed, share: 0.5 } },
      landed + 3,
    )!;
    expect(view.eaten).toBeCloseTo(0.4, 6);
  });

  it('líhně: vybíjení jen v okně a dokud je co vybíjet; po 1. 7. sežrané podle zbytku', () => {
    const hatch = { year: 521, need: 10, done: 4 };
    const state: S = { locusts: { firstYear: 520, landedDay: null, share: 1, hatch } };
    expect(sceneLocusts(state, day(521, 5, 20))).toEqual({ eaten: 0, hatching: true });
    // vybito celé – nic k vidění
    const done: S = { locusts: { ...state.locusts!, hatch: { ...hatch, done: 10 } } };
    expect(sceneLocusts(done, day(521, 5, 20))).toBeNull();
    // po 1. 7. zbytek žere a nevybíjí se
    const left: S = { locusts: { ...state.locusts!, hatch: { ...hatch, left: 0.5 } } };
    expect(sceneLocusts(left, day(521, 6, 30))).toBeNull();
    const july = sceneLocusts(left, day(521, 7, 1))!;
    expect(july.hatching).toBeUndefined();
    expect(july.eaten).toBeCloseTo(LOCUSTS.hatch.loss * 0.5, 6);
  });
});
