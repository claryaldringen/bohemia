import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  length2,
  obstaclesOf,
  transferPrecision,
  type Landscape,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { PIER } from '../../rules/rules-boats';
import { riverNetwork, riverSpotNear } from '../../boats/river-route';
import { pierFootprint } from '../../boats/pier';
import type { Position } from '../../types';
import {
  PIER_NOT_IN_RIVER,
  PIER_ONLY_AT_RIVER,
  checkPierPlacement,
  pierOrientation,
  type PierPlacementCheck,
} from '../placement-pier';

// Molo jen na břehu řeky (boats.md – Molo; plán Monoxyly a molo, Úloha 3): řeka kostry i řeka
// prémie, ne potok; natočení k vodě dopočítá doména.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
const slice = (...rivers: SkeletonRiverPort[]): SkeletonSlice => ({ world: 1, rivers, trails: [] });
const SOUTOK = slice(port('N', 50, 40, 'in'), port('E', 64, 25, 'in'), port('S', 80, 45, 'out'));
const ROVNE = slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out'));

const confluence = generateLandscape(1, SKELETON, undefined, SOUTOK);
const straight = generateLandscape(1, SKELETON, undefined, ROVNE);
/** Prémiová řeka verze 1 (`Landscape.river`, bez výřezu kostry). */
const premium = generateLandscape(42, CURRENT_LAYER_VERSIONS, 'confluence');
const plain = generateLandscape(42);

/** Bod na břehu řeky: od osy kolmo o polovinu šířky + `gap` m, na straně `side`. */
function bankPoint(l: Landscape, at: number, gap: number, side: 1 | -1): Position {
  const net = riverNetwork(l)!;
  const axis = net.axes[0]!;
  const i = Math.max(1, Math.floor(at * (axis.length - 2)));
  const a = axis[i]!;
  const b = axis[i + 1]!;
  const len = length2(b.x - a.x, b.z - a.z);
  const half = side > 0 ? a.halfLeft : a.halfRight;
  return {
    x: a.x + (side * -(b.z - a.z) * (half + gap)) / len,
    z: a.z + (side * (b.x - a.x) * (half + gap)) / len,
    rotation: 0,
  };
}

/** První přijatý bod na břehu řeky (zkouší body podél osy, obě strany). */
function accepted(l: Landscape): { position: Position; check: PierPlacementCheck } {
  for (let k = 1; k <= 19; k++) {
    for (const side of [1, -1] as const) {
      for (const gap of [2, 4]) {
        const position = bankPoint(l, k / 20, gap, side);
        const check = checkPierPlacement(l, null, position);
        if (check.ok) return { position, check };
      }
    }
  }
  throw new Error('na břehu řeky se nenašlo místo pro molo');
}

describe('checkPierPlacement', () => {
  for (const [name, l] of [
    ['soutok kostry', confluence],
    ['rovná řeka kostry', straight],
    ['řeka prémie (verze 1)', premium],
  ] as const) {
    it(`na břehu řeky (${name}) přijato a natočení míří k vodě`, () => {
      const { position, check } = accepted(l);
      expect(check.position).toBeDefined();
      const placed = check.position!;
      expect([placed.x, placed.z]).toEqual([position.x, position.z]);
      // špička mola je blíž k ose řeky než pevný konec
      const net = riverNetwork(l)!;
      const end = {
        x: placed.x + Math.sin(placed.rotation) * PIER.lengthM,
        z: placed.z + Math.cos(placed.rotation) * PIER.lengthM,
      };
      const here = riverSpotNear(net, placed.x, placed.z, 50)!;
      const there = riverSpotNear(net, end.x, end.z, 50)!;
      expect(there.bankM).toBeLessThan(here.bankM);
      // půdorys leží v krajině sídla
      expect(pierFootprint(placed)).toHaveLength(4);
    });
  }

  it('mapa bez řeky a daleko od řeky: Molo jen na břehu řeky.', () => {
    expect(riverNetwork(plain)).toBeNull();
    expect(checkPierPlacement(plain, null, { x: 0, z: 0, rotation: 0 })).toMatchObject({
      ok: false,
      reason: PIER_ONLY_AT_RIVER,
    });
    const far = bankPoint(confluence, 0.5, PIER.lengthM + 20, -1);
    expect(checkPierPlacement(confluence, null, far)).toMatchObject({
      ok: false,
      reason: PIER_ONLY_AT_RIVER,
    });
  });

  it('na břehu potoka (daleko od řeky) odmítnuto', () => {
    const net = riverNetwork(confluence)!;
    const half = (confluence.size * confluence.cellSizeM) / 2;
    const brook = confluence.stream
      .map((p) => ({
        x: -half + (p.x + 0.5) * confluence.cellSizeM,
        z: -half + (p.y + 0.5) * confluence.cellSizeM,
      }))
      .find((p) => riverSpotNear(net, p.x, p.z, 60) === null);
    expect(brook).toBeDefined();
    expect(checkPierPlacement(confluence, null, { ...brook!, rotation: 0 })).toMatchObject({
      ok: false,
      reason: PIER_ONLY_AT_RIVER,
    });
  });

  it('uprostřed řeky: Molo nesmí do řeky celé.', () => {
    const net = riverNetwork(straight)!;
    const mid = net.axes[0]![Math.floor(net.axes[0]!.length / 2)]!;
    expect(checkPierPlacement(straight, null, { x: mid.x, z: mid.z, rotation: 0 })).toMatchObject({
      ok: false,
      reason: PIER_NOT_IN_RIVER,
    });
  });

  it('natočení z domény nezávisí na natočení ve vstupu', () => {
    const { position } = accepted(straight);
    const a = checkPierPlacement(straight, null, { ...position, rotation: 0 });
    const b = checkPierPlacement(straight, null, { ...position, rotation: 2 });
    expect(b.position).toEqual(a.position);
    expect(pierOrientation(straight, position.x, position.z)!.rotation).toBe(a.position!.rotation);
  });

  it('nepřekryje jiné molo', () => {
    const { position, check } = accepted(straight);
    const village = {
      dwellings: [],
      constructions: [],
      piers: [{ position: check.position! }],
    } as unknown as Parameters<typeof checkPierPlacement>[1];
    const again = checkPierPlacement(straight, village, position);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('Překrývá se s molem.');
  });
});

describe('molo s přesností prohlížeče', () => {
  it('server (plná přesnost) i prohlížeč (transferPrecision) spočítají totéž místo i natočení', () => {
    let differs = 0;
    for (const l of [confluence, straight, premium]) {
      const browser = transferPrecision(l);
      const obstacles = obstaclesOf(l);
      const full = riverNetwork(l)!;
      const axis = riverNetwork(browser)!.axes[0]!;
      let checked = 0;
      for (let i = 1; i + 1 < axis.length; i += 3) {
        const a = axis[i]!;
        const b = axis[i + 1]!;
        const len = length2(b.x - a.x, b.z - a.z);
        if (len === 0) continue;
        for (const side of [1, -1] as const) {
          const half = side > 0 ? a.halfLeft : a.halfRight;
          for (const gap of [1, 4, 9]) {
            const position: Position = {
              x: a.x + (side * -(b.z - a.z) * (half + gap)) / len + 0.13,
              z: a.z + (side * (b.x - a.x) * (half + gap)) / len - 0.07,
              rotation: 0,
            };
            const check = checkPierPlacement(browser, null, position, obstacles);
            expect(checkPierPlacement(l, null, position, obstacles)).toEqual(check);
            if (check.ok) checked++;
            // místo u řeky z os plné přesnosti by vyšlo o zlomek mm jinde – test má smysl
            const spot = riverSpotNear(full, position.x, position.z, PIER.lengthM);
            const shown = riverSpotNear(
              riverNetwork(browser)!,
              position.x,
              position.z,
              PIER.lengthM,
            );
            if (spot && shown && (spot.x !== shown.x || spot.z !== shown.z)) differs++;
          }
        }
      }
      expect(checked).toBeGreaterThan(0);
    }
    expect(differs).toBeGreaterThan(0);
  });
});
