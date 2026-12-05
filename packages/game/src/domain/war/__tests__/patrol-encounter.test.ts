import { describe, expect, it } from 'vitest';
import type { Pos } from '../march-grid';
import { patrolPasses, patrolVerdict, type PatrolPass } from '../patrol-encounter';
import { straightMapPath } from '../patrol-path';
import {
  OPEN_DIRECTION,
  type PatrolDirection,
  type PatrolPoint,
  type PatrolSettings,
} from '../patrol-types';
import { WAR } from '../rules-war';

// Setkání s hlídkou (plán 2026-12-05-patrols – Úloha 3, Rozhodnutí plánu 4 a 5).

const CELL = { x: 3, y: -2 };
const GATE: Pos = { x: 0, z: 0 };
const BLOCK: PatrolDirection = { blocked: true, feeCoins: 5, ownPass: true };

function point(over: Partial<PatrolPoint> = {}): PatrolPoint {
  return {
    key: 'j1:1',
    journeyId: 'j1',
    homeVillageId: 'v1',
    houseId: 'h1',
    playerId: 'p1',
    partyId: 1,
    groupId: 1,
    cell: { ...CELL },
    pos: { x: 400, z: 0 },
    sightM: WAR.sight.openM,
    target: { ...GATE },
    settings: { inward: BLOCK, outward: BLOCK },
    ...over,
  };
}

describe('patrolPasses – dohled', () => {
  it('cesta 100 m od hlídky v otevřené krajině potká, 200 m ne', () => {
    const near = patrolPasses([point()], CELL, [
      { x: -900, z: 100 },
      { x: 900, z: 100 },
    ]);
    expect(near).toHaveLength(1);
    expect(near[0]!.at).toBeCloseTo(1300, 6);
    const far = patrolPasses([point()], CELL, [
      { x: -900, z: 200 },
      { x: 900, z: 200 },
    ]);
    expect(far).toEqual([]);
  });

  it('sightM 50 – 80 m nepotká, 40 m potká', () => {
    const forest = point({ sightM: WAR.sight.forestM });
    const path = (z: number): Pos[] => [
      { x: -900, z },
      { x: 900, z },
    ];
    expect(patrolPasses([forest], CELL, path(80))).toEqual([]);
    expect(patrolPasses([forest], CELL, path(40))).toHaveLength(1);
  });

  it('hlídka jiné mapy se nepočítá', () => {
    const other = point({ cell: { x: 4, y: -2 } });
    const path: Pos[] = [
      { x: -900, z: 0 },
      { x: 900, z: 0 },
    ];
    expect(patrolPasses([other], CELL, path)).toEqual([]);
  });

  it('lomená cesta – bod nejblíž na druhém úseku, délka cesty k němu', () => {
    const passes = patrolPasses([point({ pos: { x: 100, z: -400 } })], CELL, [
      { x: -960, z: 300 },
      { x: 0, z: 300 },
      { x: 0, z: -960 },
    ]);
    expect(passes).toHaveLength(1);
    expect(passes[0]!.at).toBeCloseTo(960 + 700, 6);
    // na druhém úseku se poutník od cíle (0, 0) vzdaluje
    expect(passes[0]!.way).toBe('outward');
  });

  it('dvě hlídky v pořadí cesty', () => {
    const a = point({ key: 'j2:1', journeyId: 'j2', pos: { x: 600, z: 0 } });
    const b = point({ key: 'j1:1', pos: { x: -300, z: 30 } });
    const passes = patrolPasses([a, b], CELL, [
      { x: -960, z: 0 },
      { x: 960, z: 0 },
    ]);
    expect(passes.map((p) => p.point.key)).toEqual(['j1:1', 'j2:1']);
    expect(passes[0]!.at).toBeCloseTo(660, 6);
    expect(passes[1]!.at).toBeCloseTo(1560, 6);
  });
});

describe('patrolPasses – směr', () => {
  it('ke dvorci = inward, od dvorce = outward', () => {
    const p = point({ pos: { x: 400, z: 0 } });
    const toGate: Pos[] = [
      { x: 960, z: 0 },
      { x: 0, z: 0 },
    ];
    expect(patrolPasses([p], CELL, toGate)[0]!.way).toBe('inward');
    expect(patrolPasses([p], CELL, [...toGate].reverse())[0]!.way).toBe('outward');
    // míjí hlídku stranou – rozhoduje, kam se v bodě nejblíž hlídce blíží
    const byWest: Pos[] = [
      { x: 960, z: 120 },
      { x: -960, z: 120 },
    ];
    expect(patrolPasses([p], CELL, byWest)[0]!.way).toBe('inward');
    expect(patrolPasses([p], CELL, [...byWest].reverse())[0]!.way).toBe('outward');
  });

  it('hlídka na cíli = dovnitř (míjí ji v kterémkoli místě kroku)', () => {
    const p = point({ pos: { ...GATE } });
    for (let off = 0; off < 10; off += 0.5) {
      const path: Pos[] = [
        { x: -900 + off, z: 60 },
        { x: 900 + off, z: 60 },
      ];
      expect(patrolPasses([p], CELL, path)[0]!.way).toBe('inward');
      expect(patrolPasses([p], CELL, [...path].reverse())[0]!.way).toBe('inward');
    }
  });

  it('hlídka na cíli – cesta do branky dovnitř, z branky ven', () => {
    const p = point({ pos: { ...GATE } });
    const edge = { x: 3, y: -1 };
    expect(patrolPasses([p], CELL, straightMapPath(CELL, edge, GATE))[0]!.way).toBe('inward');
    expect(patrolPasses([p], CELL, straightMapPath(CELL, GATE, edge))[0]!.way).toBe('outward');
  });

  it('mapa bez vsi – směr ke středu mapy', () => {
    const p = point({ pos: { x: -500, z: 40 }, target: { x: 0, z: 0 } });
    const fromWest = straightMapPath(CELL, { x: 2, y: -2 }, { x: 4, y: -2 });
    const pass = patrolPasses([p], CELL, fromWest);
    expect(pass).toHaveLength(1);
    expect(pass[0]!.way).toBe('inward');
    expect(pass[0]!.at).toBeCloseTo(460, 6);
  });
});

function pass(settings: Partial<PatrolSettings>, way: PatrolPass['way'] = 'inward'): PatrolPass {
  return {
    point: point({ settings: { inward: BLOCK, outward: BLOCK, ...settings } }),
    way,
    at: 0,
  };
}

describe('patrolVerdict', () => {
  it('cizí platí poplatek – výprava jiné vsi i karavana', () => {
    expect(patrolVerdict(pass({}), 'v9')).toEqual({ kind: 'fee', coins: 5 });
    expect(patrolVerdict(pass({}), null)).toEqual({ kind: 'fee', coins: 5 });
  });

  it('poplatek 0 je volno', () => {
    const zero = pass({ inward: { blocked: true, feeCoins: 0, ownPass: false } });
    expect(patrolVerdict(zero, 'v9')).toEqual({ kind: 'free' });
    expect(patrolVerdict(zero, null)).toEqual({ kind: 'free' });
  });

  it('vlastní s ownPass projde, bez něj blocked', () => {
    expect(patrolVerdict(pass({}), 'v1')).toEqual({ kind: 'free' });
    const closed = pass({ inward: { blocked: true, feeCoins: 1_000_000, ownPass: false } });
    expect(patrolVerdict(closed, 'v1')).toEqual({ kind: 'blocked' });
    expect(patrolVerdict(closed, 'v9')).toEqual({ kind: 'fee', coins: 1_000_000 });
  });

  it('neblokovaný směr volno', () => {
    const outOnly = pass({ inward: OPEN_DIRECTION });
    expect(patrolVerdict(outOnly, 'v9')).toEqual({ kind: 'free' });
    expect(patrolVerdict(outOnly, 'v1')).toEqual({ kind: 'free' });
    expect(patrolVerdict(pass({ inward: OPEN_DIRECTION }, 'outward'), 'v9')).toEqual({
      kind: 'fee',
      coins: 5,
    });
    const odd = pass({ inward: { blocked: false, feeCoins: 7, ownPass: false } });
    expect(patrolVerdict(odd, 'v1')).toEqual({ kind: 'free' });
    expect(patrolVerdict(odd, null)).toEqual({ kind: 'free' });
  });
});
