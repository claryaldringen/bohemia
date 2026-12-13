import { describe, expect, it } from 'vitest';
import { kin } from '../../village/__tests__/kin-fixtures';
import { foodNeedOf } from '../../village/people/people';
import type { JourneyState } from '../journey-types';
import { isCaptive } from '../journey-homes';
import type { BuildingTaken } from '../../village/core/building-taken';
import {
  chunksAgree,
  DAY_TICKS,
  enemyVillage,
  NEAR,
  party,
  presenceIn,
  run,
  worldOf,
  type CaptureRun,
} from './capture-fixtures';
import { SUMMER } from './war-fixtures';

// Na místě – jídlo z budov (plán Dobývání budov – Úloha 6; Rozhodnutí plánu 9): lidé výpravy na mapě
// vsi ve válce jedí napřed z budov, které mají k dispozici, teprve pak, co nesou.

const goodsSum = (b: BuildingTaken): number =>
  Object.values(b.goods).reduce((a, x) => a + (x ?? 0), 0);

/** Výprava běží přes hranici dne (začátek dne = doplnění a jídlo). */
function runAcrossDay(world: ReturnType<typeof worldOf>, from: JourneyState): CaptureRun {
  return run(world, from, DAY_TICKS + 2);
}

const takenOf = (r: CaptureRun): BuildingTaken[] =>
  r.events.flatMap((e) => (e.body.kind === 'building-taken' ? [e.body as BuildingTaken] : []));

/** Muži výpravy uvnitř obydlí 2 Kněžic (hlouček je `inside`). */
function partyInHouse(men: number, foodKg: number): JourneyState {
  const s = party(men, NEAR, { foodKg });
  for (const g of s.groups) {
    g.inside = {
      kind: 'house',
      villageId: 'knezice',
      dwellingId: 2,
      door: { ...NEAR },
      enteredTick: s.tick,
    };
  }
  return s;
}

/** Přidá `captives` zajatců (číslo 100+) do hloučku výpravy. */
function withCaptives(s: JourneyState, captives: number): JourneyState {
  const g = s.groups[0]!;
  const own = s.members[0]!;
  for (let i = 0; i < captives; i++) {
    s.members.push({
      ...structuredClone(own),
      ref: { villageId: 'knezice', personId: 100 + i },
      lord: false,
      group: g.id,
      captive: {
        prisonerId: `journey:${s.id}:knezice:${100 + i}`,
        home: null,
        captorVillageId: 'lhota',
        sinceDay: s.day,
        person: kin({ id: 100 + i, age: 30, sex: 'male' }, SUMMER),
      },
    });
  }
  return s;
}

describe('Jídlo z budov k dispozici', () => {
  it('na mapě vsi ve válce jedí napřed z budov k dispozici, pak co nesou', () => {
    const r = runAcrossDay(worldOf(enemyVillage()), party(2, NEAR, { foodKg: 5 }));
    expect(r.state.members.map((m) => m.foodKg)).toEqual([5, 5]);
    expect(r.events.map((e) => e.body)).toContainEqual(
      expect.objectContaining({ kind: 'building-taken', eaten: true }),
    );
  });

  it('v budově jedí napřed z ní', () => {
    const r = runAcrossDay(worldOf(enemyVillage()), partyInHouse(2, 5));
    expect(takenOf(r)[0]).toMatchObject({
      building: { kind: 'dwelling', dwellingId: 2 },
      eaten: true,
    });
  });

  it('budova s cizími lidmi – z ní nejí', () => {
    const r = runAcrossDay(
      worldOf(enemyVillage(), {
        facts: [presenceIn({ kind: 'church', churchId: 50 }, 'h-knezice')],
      }),
      party(2, NEAR, { foodKg: 5 }),
    );
    expect(takenOf(r).some((b) => b.building.kind === 'church')).toBe(false);
  });

  it('ves v míru – jedí, co nesou', () => {
    const r = runAcrossDay(worldOf(enemyVillage(), { peace: true }), party(2, NEAR, { foodKg: 5 }));
    expect(takenOf(r)).toEqual([]);
    expect(r.state.members.every((m) => (m.foodKg ?? 0) < 5)).toBe(true);
  });

  it('zajatci z budov nejí – snědené = potřeba jednoho vlastního člověka', () => {
    const s = withCaptives(party(1, NEAR, { foodKg: 5 }), 3);
    const own = s.members.find((m) => !isCaptive(m))!;
    const r = runAcrossDay(worldOf(enemyVillage()), s);
    const eaten = takenOf(r).reduce((kg, b) => kg + goodsSum(b), 0);
    expect(eaten).toBeCloseTo(foodNeedOf(own.bornDay, r.state.day));
  });

  it('vcelku = po kouscích přes hranici dne', () =>
    expect(
      chunksAgree(() => worldOf(enemyVillage()), party(2, NEAR, { foodKg: 5 }), DAY_TICKS + 2),
    ).toBe(true));
});
