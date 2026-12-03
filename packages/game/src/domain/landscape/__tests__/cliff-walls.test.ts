import { describe, expect, it } from 'vitest';
import {
  CLIFF_WALLS,
  cliffClearingOf,
  cliffDescent,
  cliffFaceHalfM,
  cliffFaceHeight,
  cliffQueryOf,
  cliffWallsOf,
  type CliffWall,
} from '../cliff-walls';
import { generateLandscape } from '../generate';
import { generateObstacles } from '../obstacles/generate';
import { CLEARED_KINDS } from '../obstacles/premium-rocks';
import { OBSTACLE_KINDS } from '../obstacles/types';

import { defaultAsset } from '../premium/assets';
import { quarryPlanOf } from '../premium/deposits';
import { PREMIUM_LAYER_VERSION } from '../premium/generate';
import { transferPrecision } from '../quantize';
import { skeletonFeaturesOf } from '../skeleton/features';
import type { SkeletonSlice } from '../skeleton/types';
import { riverCenterlines, streamCenterline } from '../stream-geometry';
import {
  CURRENT_LAYER_VERSIONS,
  SKELETON_LAYER_VERSION,
  type Landscape,
  type LayerVersions,
} from '../types';
import { promontoriesOf } from '../types';
import { tileCenterWorld } from '../world';

// Skalní stěny (landscape.md – Skalní stěny): čísla, odstupy, čelo ostrožny, lom, determinismus.

const SEEDS = Array.from({ length: 12 }, (_, i) => (i + 1) * 1000);
const maps = SEEDS.map((seed) =>
  transferPrecision(generateLandscape(seed, CURRENT_LAYER_VERSIONS)),
);

function villageOf(l: Landscape): { x: number; z: number } {
  return tileCenterWorld(l, l.villageSite.x, l.villageSite.y);
}

function bandEnds(w: CliffWall): { x: number; z: number }[] {
  return w.points.flatMap((p) => [
    { x: p.x - p.nx * p.halfBandM, z: p.z - p.nz * p.halfBandM },
    { x: p.x + p.nx * p.halfBandM, z: p.z + p.nz * p.halfBandM },
  ]);
}

describe('skalní stěny v údolí toku', () => {
  const walls = maps.map((l) => cliffWallsOf(l).filter((w) => w.kind === 'valley'));

  it('většina map má stěnu, výška a délka v mezích', () => {
    expect(walls.filter((w) => w.length > 0).length).toBeGreaterThanOrEqual(6);
    for (const w of walls.flat()) {
      expect(w.lengthM).toBeGreaterThanOrEqual(CLIFF_WALLS.valley.lengthM[0]);
      expect(w.lengthM).toBeLessThanOrEqual(CLIFF_WALLS.valley.lengthM[1]);
      expect(w.heightM).toBeGreaterThanOrEqual(cliffFaceHeight(CLIFF_WALLS.valley.minRiseM));
      expect(w.heightM).toBeLessThan(15);
      for (const p of w.points) expect(p.riseM).toBeGreaterThanOrEqual(CLIFF_WALLS.valley.minRiseM);
    }
  });

  it('celý pás aspoň 150 m od místa pro vesnici a mimo brody', () => {
    maps.forEach((l, k) => {
      const village = villageOf(l);
      const fords = [streamCenterline(l), ...riverCenterlines(l)].flatMap((c) =>
        c.points.filter((p) => p.shallow > 0),
      );
      for (const w of walls[k]!) {
        for (const e of bandEnds(w)) {
          expect(Math.hypot(e.x - village.x, e.z - village.z)).toBeGreaterThanOrEqual(150);
          for (const f of fords) {
            expect(Math.hypot(e.x - f.x, e.z - f.z)).toBeGreaterThanOrEqual(CLIFF_WALLS.fordM);
          }
        }
      }
    });
  });

  it('stěna nesahá do vody a pás vede od vody do kopce', () => {
    maps.forEach((l, k) => {
      const query = cliffQueryOf(l);
      for (const w of walls[k]!) {
        const mid = w.points[Math.floor(w.points.length / 2)]!;
        const near = streamCenterline(l).nearest(mid.x, mid.z, 200);
        const rivers = riverCenterlines(l).map((c) => c.nearest(mid.x, mid.z, 200).bankDistance);
        expect(Math.min(near.bankDistance, ...rivers)).toBeGreaterThan(mid.halfBandM);
        expect(query.at(mid.x, mid.z)?.wall).toBe(w);
      }
    });
  });

  it('herní výšky se nemění – stěny jsou jen data nad hotovou krajinou', () => {
    const l = generateLandscape(SEEDS[0]!, CURRENT_LAYER_VERSIONS);
    const heights = l.heights.slice();
    cliffWallsOf(l);
    expect(l.heights).toEqual(heights);
  });

  it('server = prohlížeč: krajina s přesností přenosu dá tytéž stěny', () => {
    const l = generateLandscape(SEEDS[1]!, CURRENT_LAYER_VERSIONS);
    const once = cliffWallsOf(transferPrecision(l));
    const decoded = JSON.parse(
      JSON.stringify({ ...transferPrecision(l), heights: [] }),
    ) as Landscape;
    const again = cliffWallsOf({
      ...decoded,
      heights: new Float32Array(transferPrecision(l).heights),
      surface: l.surface,
      fertility: l.fertility,
    });
    expect(again).toEqual(once);
  });
});

describe('skalní stěna na čele ostrožny a v lomu', () => {
  it('ostrožna má stěnu na čele – na straně odvrácené od šíje', () => {
    let checked = 0;
    for (let seed = 1; seed <= 40 && checked < 2; seed++) {
      const l = transferPrecision(generateLandscape(seed * 7, CURRENT_LAYER_VERSIONS));
      const promontory = promontoriesOf(l)[0];
      if (!promontory) continue;
      checked++;
      const wall = cliffWallsOf(l).find((w) => w.kind === 'promontory');
      expect(wall).toBeDefined();
      const c = tileCenterWorld(l, promontory.center.x, promontory.center.y);
      const neck = tileCenterWorld(
        l,
        (promontory.neck[0].x + promontory.neck[1].x) / 2,
        (promontory.neck[0].y + promontory.neck[1].y) / 2,
      );
      const mid = wall!.points[Math.floor(wall!.points.length / 2)]!;
      expect((mid.x - c.x) * (c.x - neck.x) + (mid.z - c.z) * (c.z - neck.z)).toBeGreaterThan(0);
      expect(wall!.lengthM).toBeLessThanOrEqual(CLIFF_WALLS.promontory.arcM);
    }
    expect(checked).toBe(2);
  });

  it('lom (asset na suché mapě) má stěnu podél čela', () => {
    for (const seed of [1, 2, 3]) {
      const l = transferPrecision(
        generateLandscape(seed, CURRENT_LAYER_VERSIONS, undefined, null, [defaultAsset('quarry')]),
      );
      const plan = quarryPlanOf(l);
      expect(plan).not.toBeNull();
      const wall = cliffWallsOf(l).find((w) => w.kind === 'quarry');
      expect(wall).toBeDefined();
      expect(wall!.lengthM).toBeGreaterThan(150);
      expect(wall!.heightM).toBeGreaterThanOrEqual(6);
    }
  });

  it('lom je odlesněný – paseka za hranou a před čelem bez stromů a keřů, kameny zůstanou', () => {
    const C = CLIFF_WALLS.quarry.clearing;
    for (const seed of [1, 2]) {
      const l = transferPrecision(
        generateLandscape(seed, CURRENT_LAYER_VERSIONS, undefined, null, [defaultAsset('quarry')]),
      );
      const clearing = cliffClearingOf(l);
      const wall = cliffWallsOf(l).find((w) => w.kind === 'quarry')!;
      const mid = wall.points[Math.floor(wall.points.length / 2)]!;
      const face = cliffFaceHalfM(mid.riseM);
      // pruh za hranou aspoň topM − waveM, před úpatím čela aspoň frontM − waveM
      for (const across of [-face - C.topM + C.waveM + 0.5, 0, face + C.frontM - C.waveM - 0.5]) {
        const hit = clearing.at(mid.x + mid.nx * across, mid.z + mid.nz * across);
        expect(hit?.quarry, `${seed} ${across}`).toBe(true);
        expect(hit!.distanceM).toBeLessThan(0);
      }
      const layer = generateObstacles(l);
      let trees = 0;
      let stones = 0;
      for (let i = 0; i < layer.count; i++) {
        const hit = clearing.at(layer.x[i]!, layer.z[i]!);
        if (!hit?.quarry || hit.weight < 0.2 || hit.distanceM > 0) continue;
        if (CLEARED_KINDS.has(OBSTACLE_KINDS[layer.kind[i]!]!)) trees++;
        else stones++;
      }
      expect(trees, `seed ${seed}`).toBe(0);
      expect(stones, `seed ${seed}`).toBeGreaterThan(0);
    }
  });

  it('ostrožna průsmyku na kostře má stěnu na čele, průsmyk i v lomu', () => {
    const trail: SkeletonSlice = {
      world: 1,
      rivers: [],
      trails: [
        { side: 'E', at: 40 },
        { side: 'W', at: 90 },
      ],
    };
    const versions: LayerVersions = {
      ...CURRENT_LAYER_VERSIONS,
      skeleton: SKELETON_LAYER_VERSION,
      premium: PREMIUM_LAYER_VERSION,
    };
    for (const [type, slice] of [['mountain-pass', trail]] as const) {
      const l = transferPrecision(generateLandscape(1, versions, type, slice));
      const walls = cliffWallsOf(l);
      expect(promontoriesOf(l).length, type).toBeGreaterThan(0);
      expect(walls.filter((w) => w.kind === 'promontory').length, type).toBe(
        promontoriesOf(l).length,
      );
      if (type === 'mountain-pass') expect(walls.some((w) => w.kind === 'quarry')).toBe(true);
    }
  });

  it('terasa říční nivy stěnu nemá – ani na čele, ani v údolí podél okraje (mírný svah)', () => {
    const ford: SkeletonSlice = {
      world: 1,
      rivers: [
        { side: 'N', at: 60, widthM: 35, flow: 'in' },
        { side: 'S', at: 70, widthM: 35, flow: 'out' },
      ],
      trails: [
        { side: 'W', at: 40 },
        { side: 'E', at: 90 },
      ],
    };
    const versions: LayerVersions = {
      ...CURRENT_LAYER_VERSIONS,
      skeleton: SKELETON_LAYER_VERSION,
      premium: PREMIUM_LAYER_VERSION,
    };
    const l = transferPrecision(generateLandscape(1, versions, 'river-floodplain', ford));
    const terrace = promontoriesOf(l).find((p) => p.kind === 'floodplain-terrace');
    expect(terrace).toBeDefined();
    const walls = cliffWallsOf(l);
    expect(walls.some((w) => w.kind === 'promontory')).toBe(false);
    const outline = terrace!.outline.map((q) => tileCenterWorld(l, q.x, q.y));
    const xs = outline.map((q) => q.x);
    const zs = outline.map((q) => q.z);
    for (const w of walls) {
      for (const e of bandEnds(w)) {
        const inside =
          e.x > Math.min(...xs) - CLIFF_WALLS.featureM &&
          e.x < Math.max(...xs) + CLIFF_WALLS.featureM &&
          e.z > Math.min(...zs) - CLIFF_WALLS.featureM &&
          e.z < Math.max(...zs) + CLIFF_WALLS.featureM;
        expect(inside, `${w.kind} ${e.x.toFixed(0)} ${e.z.toFixed(0)}`).toBe(false);
      }
    }
  });

  it('stěna kostry se drží dál od stezky', () => {
    const l = transferPrecision(
      generateLandscape(
        5,
        { ...CURRENT_LAYER_VERSIONS, skeleton: SKELETON_LAYER_VERSION },
        undefined,
        {
          world: 1,
          rivers: [],
          trails: [
            { side: 'W', at: 60 },
            { side: 'E', at: 70 },
          ],
        },
      ),
    );
    const legs = skeletonFeaturesOf(l)?.route?.legs ?? [];
    for (const w of cliffWallsOf(l)) {
      for (const e of [...bandEnds(w), ...w.points]) {
        for (const leg of legs) {
          for (const [x, z] of leg) {
            expect(Math.hypot(e.x - x, e.z - z)).toBeGreaterThan(CLIFF_WALLS.routeM - 8);
          }
        }
      }
    }
  });
});

describe('cliffDescent', () => {
  it('zostřený profil: od 0 do 1, roste, většina převýšení na čele', () => {
    const f = 0.06;
    for (const rise of [4.5, 10, 18]) {
      expect(cliffDescent(-1, f, rise)).toBeCloseTo(0);
      expect(cliffDescent(1, f, rise)).toBeCloseTo(1);
      let prev = -1;
      for (let u = -1; u <= 1; u += 0.01) {
        const q = cliffDescent(u, f, rise);
        expect(q).toBeGreaterThanOrEqual(prev - 1e-12);
        prev = q;
      }
      expect(cliffDescent(f, f, rise) - cliffDescent(-f, f, rise)).toBeGreaterThan(0.8);
    }
  });

  it('čelo nejvýš 40 m – zbytek převýšení na plošinu a suť', () => {
    const f = 0.06;
    expect(cliffFaceHeight(10)).toBeCloseTo(8.3);
    expect(cliffFaceHeight(60)).toBe(CLIFF_WALLS.profile.maxFaceM);
    const rise = 60;
    expect(cliffDescent(-1, f, rise)).toBeCloseTo(0);
    expect(cliffDescent(1, f, rise)).toBeCloseTo(1);
    const face = (cliffDescent(f, f, rise) - cliffDescent(-f, f, rise)) * rise;
    expect(face).toBeCloseTo(CLIFF_WALLS.profile.maxFaceM);
    // plošina : suť = 5 : 12
    const plateau = cliffDescent(-f, f, rise);
    const apron = 1 - cliffDescent(f, f, rise);
    expect(plateau / apron).toBeCloseTo(CLIFF_WALLS.profile.plateau / CLIFF_WALLS.profile.apron);
  });

  it('mírná krajina beze změny: do převýšení `tall.riseM` čelo do 15 m a nejvýš 6 m široké', () => {
    const rise = CLIFF_WALLS.tall.riseM;
    expect(cliffFaceHeight(rise)).toBeLessThan(15);
    expect(cliffFaceHalfM(rise)).toBeLessThanOrEqual(3);
    // vysoká stěna hlubokého údolí: čelo skoro celé převýšení, širší
    expect(cliffFaceHeight(40)).toBeCloseTo(33.2);
    expect(cliffFaceHalfM(50)).toBe(CLIFF_WALLS.profile.faceM[1] / 2);
  });
});
