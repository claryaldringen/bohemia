// Assety nalezišť na suché mapě (dřívější typy – premium-landscapes.md, Kalibrace): stavební kámen
// (lom ve skalní stěně), hluboká ložiska zlata (shluk zlatých výchozů na paseče), bohatá železná
// ruda (rudiště) a dobrá keramická hlína (hliniště u potoka). Výšky, plochy a vzdálenosti z rozhodnutí úlohy
// (návrh Clauda) na přijatých krajinách proti průměrné krajině téhož seedu.
import { describe, expect, it } from 'vitest';
import { landscapeHash } from '../../__tests__/landscape-checks';
import { obstaclesOf } from '../../obstacles/generate';
import type { ObstacleLayer } from '../../obstacles/types';
import { premiumFeaturesOf } from '../generate';
import { obstacleKind } from '../../obstacles/query';
import { OBSTACLE_SOURCES, ORE_FIELD_STONE_MEMBER, TREE_KINDS } from '../../obstacles/types';
import { transferPrecision } from '../../quantize';
import { streamCenterline } from '../../stream-geometry';
import { SURFACE_CODES, type Landscape } from '../../types';
import { heightAtWorld, tileCenterWorld, tileOfWorldPoint } from '../../world';
import { deepGoldSites, GOLD_DEPOSIT, goldPlan, goldPlanInputOf } from '../deposits';
import { cellPointWorld } from '../relief';
import type { PremiumAsset } from '../assets';
import type { PremiumSiteKind } from '../types';
import {
  forestShare,
  insidePolygon,
  landConnected,
  nearMeadow,
  onlySite,
  pairs,
  surfaceAtWorld,
  village,
} from './site-checks';

const SAMPLE = 10;
const OBSTACLE_SAMPLE = 4;
const TIMEOUT_MS = 120_000;
/** 2^22 – místo na zdroj v id překážky (`obstacleId`). */
const SOURCE_SHIFT = 4_194_304;

const lerp = (
  [ax, az]: readonly [number, number],
  [bx, bz]: readonly [number, number],
  t: number,
): [number, number] => [ax + (bx - ax) * t, az + (bz - az) * t];

/** Překážky vrstvy krajiny: zdroj a pořadí ve skupině (podle id), druh, poloha a měřítko. */
function obstacles(l: Landscape): {
  source: number;
  member: number;
  kind: string;
  x: number;
  z: number;
  scale: number;
}[] {
  const layer = obstaclesOf(l);
  return Array.from({ length: layer.count }, (_, i) => ({
    source: Math.floor(layer.id[i]! / SOURCE_SHIFT),
    member: layer.id[i]! % 8,
    kind: obstacleKind(layer, i),
    x: layer.x[i]!,
    z: layer.z[i]!,
    scale: layer.scale[i]!,
  }));
}

describe('quarry – lom ve skalní stěně (asset na suché mapě)', () => {
  it(
    'skalní stěna aspoň 10 m vysoká a strmá, čelem ke vsi',
    () => {
      for (const { premium } of pairs('quarry', SAMPLE)) {
        const quarry = onlySite(premium, 'quarry');
        // Obrys je obdélník: dva rohy dál od vsi jsou hrana stěny, dva bližší úpatí se sutí
        // (nezávisle na pořadí rohů). Rohy úpatí se seřadí podle protějších rohů hrany.
        const c = village(premium);
        const [back0, back1, foot0, foot1] = [...(quarry.outline! as [number, number][])].sort(
          (p, q) => Math.hypot(q[0] - c.x, q[1] - c.z) - Math.hypot(p[0] - c.x, p[1] - c.z),
        ) as [[number, number], [number, number], [number, number], [number, number]];
        const b0 = back0;
        const b1 = back1;
        const straight =
          Math.hypot(b0[0] - foot0[0], b0[1] - foot0[1]) +
          Math.hypot(b1[0] - foot1[0], b1[1] - foot1[1]);
        const crossed =
          Math.hypot(b0[0] - foot1[0], b0[1] - foot1[1]) +
          Math.hypot(b1[0] - foot0[0], b1[1] - foot0[1]);
        const [f0, f1] = straight <= crossed ? [foot0, foot1] : [foot1, foot0];
        const drops: number[] = [];
        for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const back = lerp(b0, b1, t);
          const front = lerp(f0, f1, t);
          drops.push(heightAtWorld(premium, ...back) - heightAtWorld(premium, ...front));
        }
        const mean = drops.reduce((a, b) => a + b, 0) / drops.length;
        expect(mean).toBeGreaterThanOrEqual(10);
        expect(Math.min(...drops)).toBeGreaterThanOrEqual(6);
        // Čelo míří ke vsi – úpatí je vsi blíž než hrana.
        const middle = lerp(b0, b1, 0.5);
        const foot = lerp(f0, f1, 0.5);
        expect(Math.hypot(foot[0] - c.x, foot[1] - c.z)).toBeLessThan(
          Math.hypot(middle[0] - c.x, middle[1] - c.z),
        );
      }
    },
    TIMEOUT_MS,
  );

  it(
    'na čele stěny jsou skalní výchozy a suť, stromy na něm nerostou',
    () => {
      for (const { premium, average } of pairs('quarry', OBSTACLE_SAMPLE)) {
        const outline = onlySite(premium, 'quarry').outline!;
        const inside = obstacles(premium).filter((o) => insidePolygon(outline, o.x, o.z));
        const rocks = inside.filter((o) => o.source === OBSTACLE_SOURCES.quarryRock);
        expect(rocks.filter((o) => o.kind === 'outcrop').length).toBeGreaterThanOrEqual(20);
        expect(rocks.some((o) => o.kind === 'boulder' || o.kind === 'stone')).toBe(true);
        expect(inside.filter((o) => TREE_KINDS.includes(o.kind as never))).toHaveLength(0);
        // Průměrná krajina lom nemá.
        expect(obstacles(average).some((o) => o.source === OBSTACLE_SOURCES.quarryRock)).toBe(
          false,
        );
      }
    },
    TIMEOUT_MS,
  );

  it(
    'lom nechá místo vsi, louky a les u vsi jako v průměrné krajině',
    () => {
      for (const { premium, average } of pairs('quarry', SAMPLE)) {
        expect(premium.villageSite).toEqual(average.villageSite);
        expect(nearMeadow(premium)).toBeGreaterThanOrEqual(0.99 * nearMeadow(average));
        expect(Math.abs(forestShare(premium) - forestShare(average))).toBeLessThanOrEqual(0.01);
        expect(premium.stream).toEqual(average.stream);
      }
    },
    TIMEOUT_MS,
  );
});

describe('gold – shluk zlatých výchozů na paseče (po vzoru 0 A.D., asset na suché mapě)', () => {
  const G = GOLD_DEPOSIT;
  /** Zlaté skály ložiska a obyčejné kameny na paseče (pořadí ve skupině v id). */
  const goldRocks = (l: Landscape): ReturnType<typeof obstacles> =>
    obstacles(l).filter((o) => o.source === OBSTACLE_SOURCES.oreRock && o.member === 0);
  const fieldStones = (l: Landscape): ReturnType<typeof obstacles> =>
    obstacles(l).filter(
      (o) => o.source === OBSTACLE_SOURCES.oreRock && o.member === ORE_FIELD_STONE_MEMBER,
    );

  it(
    'shluk 600–1000 m od vsi na rovině nebo mírném svahu, ne na kopci – terén beze změny',
    () => {
      for (const { premium, average } of pairs('gold', SAMPLE)) {
        const deposit = onlySite(premium, 'deposit');
        const c = village(premium);
        const d = Math.hypot(deposit.x - c.x, deposit.z - c.z);
        expect(d).toBeGreaterThanOrEqual(600);
        expect(d).toBeLessThanOrEqual(1000);
        expect(deposit.line).toBeUndefined();
        expect(deposit.outline!.length).toBeGreaterThanOrEqual(8);
        for (const [x, z] of deposit.outline!) {
          expect(Math.hypot(x - deposit.x, z - deposit.z)).toBeCloseTo(G.clusterM, 3);
        }
        // Terén se nemění – žádný hřbet ani kopec.
        expect(premium.heights).toEqual(average.heights);
        const h = (dx: number, dz: number): number =>
          heightAtWorld(premium, deposit.x + dx, deposit.z + dz);
        const s = G.slopeSpanM;
        const slope = Math.hypot((h(s, 0) - h(-s, 0)) / (2 * s), (h(0, s) - h(0, -s)) / (2 * s));
        expect(slope).toBeLessThanOrEqual(G.maxSlope);
        const r = G.hillRingM;
        let around = 0;
        for (let k = 0; k < 8; k++) {
          around += h(r * Math.cos((k * Math.PI) / 4), r * Math.sin((k * Math.PI) / 4));
        }
        expect(h(0, 0) - around / 8).toBeLessThanOrEqual(G.maxHillM);
      }
    },
    TIMEOUT_MS,
  );

  it(
    'uprostřed velký zlatý výchoz, kolem menší a kameny, paseka bez stromů a keřů',
    () => {
      for (const { premium, average } of pairs('gold', OBSTACLE_SAMPLE)) {
        const deposit = onlySite(premium, 'deposit');
        const at = (o: { x: number; z: number }): number =>
          Math.hypot(o.x - deposit.x, o.z - deposit.z);
        const gold = goldRocks(premium);
        const [main, ...rest] = [...gold].sort((a, b) => b.scale - a.scale);
        expect(main!.kind).toBe('outcrop');
        expect(at(main!)).toBeLessThan(1);
        const small = rest.filter((o) => o.kind === 'outcrop');
        expect(small.length).toBeGreaterThanOrEqual(4);
        for (const o of rest) {
          expect(o.scale).toBeLessThan(main!.scale * 0.7);
          expect(at(o)).toBeLessThanOrEqual(G.goldStoneM[1] + 0.01);
        }
        for (const o of small) expect(insidePolygon(deposit.outline!, o.x, o.z)).toBe(true);
        // Mírně kamenité místo – obyčejné kameny po paseče.
        const stones = fieldStones(premium);
        expect(stones.length).toBeGreaterThanOrEqual(5);
        for (const o of stones) expect(at(o)).toBeGreaterThanOrEqual(G.fieldStoneM[0] - 0.01);
        // Les drží odstup: stromy, pařezy ani keře na paseče nestojí, les ustoupil louce.
        const cleared = obstacles(premium).filter(
          (o) =>
            (TREE_KINDS.includes(o.kind as never) || o.kind === 'shrub' || o.kind === 'stump') &&
            at(o) <= G.treeFreeM,
        );
        expect(cleared).toHaveLength(0);
        for (let r = 0; r <= 50; r += 10) {
          for (let k = 0; k < 12; k++) {
            const x = deposit.x + r * Math.cos((k * Math.PI) / 6);
            const z = deposit.z + r * Math.sin((k * Math.PI) / 6);
            expect(surfaceAtWorld(premium, x, z)).not.toBe(SURFACE_CODES.forest);
          }
        }
        expect(obstacles(average).some((o) => o.source === OBSTACLE_SOURCES.oreRock)).toBe(false);
      }
    },
    TIMEOUT_MS,
  );

  it(
    'mělká kamenitá půda u shluku, místo vsi, louky a les u vsi jako v průměrné krajině',
    () => {
      for (const { premium, average } of pairs('gold', SAMPLE)) {
        const deposit = onlySite(premium, 'deposit');
        const tile = tileOfWorldPoint(premium, deposit.x, deposit.z)!;
        expect(premium.fertility[tile.y * premium.size + tile.x]).toBeLessThanOrEqual(
          G.shallowFertility,
        );
        expect(premium.villageSite).toEqual(average.villageSite);
        expect(nearMeadow(premium)).toBeGreaterThanOrEqual(0.99 * nearMeadow(average));
        expect(Math.abs(forestShare(premium) - forestShare(average))).toBeLessThanOrEqual(0.01);
        expect(premium.stream).toEqual(average.stream);
        // Povrch se mění jen na paseče.
        for (let i = 0; i < premium.surface.length; i++) {
          if (premium.surface[i] === average.surface[i]) continue;
          const x = i % premium.size;
          const y = Math.floor(i / premium.size);
          const p = tileCenterWorld(premium, x, y);
          expect(Math.hypot(p.x - deposit.x, p.z - deposit.z)).toBeLessThanOrEqual(G.clearingM);
        }
      }
    },
    TIMEOUT_MS,
  );

  it(
    'determinismus – místo je čistá funkce vody, vsi a výšek (paseka v terénu i prvek sedí)',
    () => {
      for (const { premium, average } of pairs('gold', SAMPLE)) {
        const deposit = onlySite(premium, 'deposit');
        // Z průměrné krajiny téhož pokusu (stejná voda a výšky, les bez paseky) vyjde totéž místo.
        const fromAverage = goldPlan(goldPlanInputOf(transferPrecision(average)))!;
        const [x, z] = cellPointWorld(average, fromAverage.x, fromAverage.y);
        expect([x, z]).toEqual([deposit.x, deposit.z]);
        expect(deepGoldSites(transferPrecision(premium))).toEqual(
          deepGoldSites(transferPrecision(premium)),
        );
      }
    },
    TIMEOUT_MS,
  );
});

const BANK_ASSETS: readonly {
  type: PremiumAsset;
  kind: PremiumSiteKind;
  name: string;
  bankM: number;
}[] = [
  { type: 'iron-ore', kind: 'iron-ore', name: 'rudiště s bohatou rudou', bankM: 12 },
  { type: 'clay', kind: 'clay', name: 'hliniště', bankM: 9 },
];

for (const { type, kind, name, bankM } of BANK_ASSETS) {
  describe(`${type} – ${name} u potoka`, () => {
    it(
      `${name} do 500 m od vsi, na louce u potoka a ze vsi po souši`,
      () => {
        for (const { premium } of pairs(type, SAMPLE)) {
          const site = onlySite(premium, kind);
          const c = village(premium);
          for (const [x, z] of site.outline!) {
            expect(Math.hypot(x - c.x, z - c.z)).toBeLessThanOrEqual(500);
          }
          expect(surfaceAtWorld(premium, site.x, site.z)).toBe(SURFACE_CODES.meadow);
          const bank = streamCenterline(premium).nearest(site.x, site.z).bankDistance;
          expect(bank).toBeGreaterThan(0);
          expect(bank).toBeLessThanOrEqual(bankM);
          expect(landConnected(premium, c, site)).toBe(true);
        }
      },
      TIMEOUT_MS,
    );

    it(
      'krajina zůstane průměrná – jen místo naleziště',
      () => {
        for (const { premium, average } of pairs(type, SAMPLE)) {
          expect(landscapeHash(premium)).toBe(landscapeHash(average));
        }
        const { premium, average } = pairs(type, 1)[0]!;
        // Skalní stěny (landscape.md – Skalní stěny) se naleziště drží dál – jinak stejné překážky.
        const sites = premiumFeaturesOf(premium)?.sites ?? [];
        expect(outsideOf(obstaclesOf(premium), sites)).toEqual(
          outsideOf(obstaclesOf(average), sites),
        );
      },
      TIMEOUT_MS,
    );
  });
}

/** Id překážek dál než 250 m od prvků typu (skalní stěna u naleziště odpadne i se skalami). */
function outsideOf(layer: ObstacleLayer, sites: readonly { x: number; z: number }[]): number[] {
  const ids: number[] = [];
  for (let i = 0; i < layer.count; i++) {
    if (sites.every((s) => Math.hypot(layer.x[i]! - s.x, layer.z[i]! - s.z) > 250)) {
      ids.push(layer.id[i]!);
    }
  }
  return ids;
}
