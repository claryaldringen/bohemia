import { describe, expect, it } from 'vitest';
import { ALREADY_BURNING, burnBlock, burnCost, burnStructure } from '../burn';
import {
  NOTHING_TO_DISMANTLE,
  demolishStructure,
  demolitionOf,
  finishDemolition,
} from '../demolition';
import { MANOR_STAYS, STONE_BRIDGE_STAYS } from '../structure-use';
import { villageManorId } from '../../people/manor';
import { fireDay } from '../../disasters/fire';
import { DEMOLITION, GRAIN_PITS, WOODEN_BRIDGE } from '../../rules';
import { FORTIFICATIONS } from '../../rules/rules-fortifications';
import type { Bridge, GrainPit, VillageState } from '../../types';
import { Y1, idol, json, pen, village } from '../../__tests__/abandonment-fixtures';

// Zapálit stavbu (demolition.md – Rozebrat a Zapálit; plán 2026-12-12-dismantle-burn – Úloha 2).

function ok(r: ReturnType<typeof burnStructure>): VillageState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

const bridge = (id: number, kind: Bridge['kind'] = 'wood'): Bridge =>
  ({
    id,
    kind,
    ends: [
      [40, 40],
      [40, 60],
    ],
    builtDay: Y1 - 365,
  }) as Bridge;

const pit = (id: number): GrainPit => ({
  id,
  x: 50,
  z: 50,
  capacityKg: 1500,
  grainKg: 0,
  state: 'empty',
  dugDay: Y1 - 365,
});

function fixture(): VillageState {
  const s = village(Y1);
  s.pens = [pen(1)];
  s.sacredBuildings = [idol(7, 40, 40, Y1 - 365)];
  s.bridges = [bridge(8), bridge(9, 'stone')];
  s.grainPits = [pit(10)];
  return s;
}

const HOUSE = { structure: 'dwelling', id: 2 } as const;

describe('Zapálit – hořlavá stavba', () => {
  it('obydlí: zítřejší požár zapálený vlastními lidmi, vstup beze změny, podruhé „už hoří“', () => {
    const s = fixture();
    const before = json(s);
    expect(burnCost(s, HOUSE, Y1)).toEqual({ fire: true });
    const next = ok(burnStructure(s, Y1, HOUSE));
    expect(s).toEqual(before);
    expect(next.disasters?.arson).toEqual({ day: Y1 + 1, dwellingIds: [2], own: [2] });
    expect(burnBlock(next, HOUSE, Y1)).toBe(ALREADY_BURNING);
    expect(next.logStacks ?? []).toEqual([]);
  });

  it('obydlí shoří následující den jako požár – kronika bez „Nepřítel“', () => {
    const next = ok(burnStructure(fixture(), Y1, HOUSE));
    const [event] = fireDay(next, Y1 + 1, null, null, 0);
    expect(event).toMatchObject({ kind: 'fire', startedDwellingId: 2, own: true });
    expect(event).not.toHaveProperty('arson');
    if (event?.kind !== 'fire') throw new Error('požár');
    expect(event.burnedDwellingIds).toContain(2);
  });

  it('ohrada shoří hned, zvířata bez ohrady, klády žádné', () => {
    const next = ok(burnStructure(fixture(), Y1, { structure: 'pen', id: 1 }));
    expect(next.pens ?? []).toEqual([]);
    expect(next.chronicle.at(-1)).toEqual({
      day: Y1,
      kind: 'structure-demolished',
      structure: 'pen',
      id: 1,
      logs: 0,
      how: 'burned',
    });
    expect(next.logStacks ?? []).toEqual([]);
  });

  it('dvorec ani kamenný most zapálit nejde', () => {
    const s = fixture();
    const manor = { structure: 'dwelling', id: villageManorId(s)! } as const;
    expect(burnBlock(s, manor, Y1)).toBe(MANOR_STAYS);
    expect(burnCost(s, manor, Y1)).toBeNull();
    const stone = { structure: 'bridge', id: 9 } as const;
    expect(burnStructure(s, Y1, stone)).toEqual({ ok: false, reason: STONE_BRIDGE_STAYS });
    expect(burnCost(s, stone, Y1)).toBeNull();
  });
});

describe('Zapálit – nehořlavá stavba', () => {
  it('dřevěný most: přeseknout za práci útoku, po dokončení přeseknutý, klády žádné', () => {
    const ref = { structure: 'bridge', id: 8 } as const;
    const labor = WOODEN_BRIDGE.cutManHours / DEMOLITION.hoursPerManDay;
    expect(burnCost(fixture(), ref, Y1)).toEqual({ fire: false, laborManDays: labor });
    const next = ok(burnStructure(fixture(), Y1, ref));
    const c = demolitionOf(next, ref)!;
    expect(c).toMatchObject({ cost: labor, demolition: { ...ref, destroy: true } });
    c.done = c.cost;
    expect(finishDemolition(next, Y1 + 2, c)).toMatchObject({ how: 'destroyed', logs: 0 });
    expect(next.bridges!.find((b) => b.id === 8)).toMatchObject({ goneDay: Y1 + 2, gone: 'cut' });
  });

  it('modla: podetnout, zbyde zbytek, klády žádné', () => {
    const ref = { structure: 'idol', id: 7 } as const;
    const next = ok(burnStructure(fixture(), Y1, ref));
    const c = demolitionOf(next, ref)!;
    expect(c.cost).toBeCloseTo(
      FORTIFICATIONS.assault.manHours.cutFence / DEMOLITION.hoursPerManDay,
      9,
    );
    c.done = c.cost;
    finishDemolition(next, Y1 + 1, c);
    expect(next.sacredBuildings ?? []).toEqual([]);
    expect(next.sacredRuins).toEqual([expect.objectContaining({ id: 7, kind: 'idol' })]);
    expect(next.logStacks ?? []).toEqual([]);
  });

  it('obilná jáma: práce jako dřív bourání, zmizí, Rozebrat nejde', () => {
    const ref = { structure: 'grain-pit', id: 10 } as const;
    const s = fixture();
    expect(burnCost(s, ref, Y1)).toEqual({
      fire: false,
      laborManDays: DEMOLITION.laborShare * GRAIN_PITS.digManDays,
    });
    expect(demolishStructure(s, Y1, ref)).toEqual({ ok: false, reason: NOTHING_TO_DISMANTLE });
    const next = ok(burnStructure(s, Y1, ref));
    const c = demolitionOf(next, ref)!;
    c.done = c.cost;
    finishDemolition(next, Y1 + 1, c);
    expect(next.grainPits ?? []).toEqual([]);
  });
});

describe('Rozebrat jen tam, kde se vrací materiál', () => {
  it('most a jáma ne, obydlí a modla ano', () => {
    const s = fixture();
    expect(demolishStructure(s, Y1, { structure: 'bridge', id: 8 })).toEqual({
      ok: false,
      reason: NOTHING_TO_DISMANTLE,
    });
    expect(demolishStructure(s, Y1, HOUSE).ok).toBe(true);
    expect(demolishStructure(s, Y1, { structure: 'idol', id: 7 }).ok).toBe(true);
  });
});
