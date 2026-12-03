// Typ reliéfu (premium-landscapes.md – Typy krajin): horský průsmyk se stezkou (průchod 1 na suché
// mapě; posvátná hora zanikla – Kalibrace 2. 12. 2026).
// Převýšení, plochy a vzdálenosti z rozhodnutí úlohy (návrh Clauda) na
// přijatých krajinách proti průměrné krajině téhož seedu.
import { describe, expect, it } from 'vitest';
import { computeFertility, meanLandHeight } from '../../fertility';
import { NEAR_SITE_RADIUS_CELLS } from '../../band';
import { generateLandscapeAttempt } from '../../generate';
import { distanceToMask } from '../../grid';
import { generateTerrain } from '../../terrain';
import { generateVegetation } from '../../vegetation';
import { CURRENT_LAYER_VERSIONS, SURFACE_CODES, type Landscape } from '../../types';
import { heightAtWorld, tileOfWorldPoint } from '../../world';
import { MOUNTAIN_PASS, PASS_STREAM } from '../relief';
import {
  edgeSide,
  expectBreach,
  expectPassHill,
  landConnected,
  lineDistance,
  onlySite,
  pairs,
  surfaceAtWorld,
  village,
} from './site-checks';

const SAMPLE = 10;
const TIMEOUT_MS = 120_000;

/** Body úsečky po krocích `step` m (včetně konců). */
function along(
  [ax, az]: readonly [number, number],
  [bx, bz]: readonly [number, number],
  step: number,
): [number, number][] {
  const length = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(length / step));
  return Array.from({ length: n + 1 }, (_, k): [number, number] => [
    ax + ((bx - ax) * k) / n,
    az + ((bz - az) * k) / n,
  ]);
}

/** Výškový rozdíl krajiny (m). */
function reliefOf(l: Landscape): number {
  let min = Infinity;
  let max = -Infinity;
  for (const h of l.heights) {
    min = Math.min(min, h);
    max = Math.max(max, h);
  }
  return max - min;
}

describe('mountain-pass – horský průsmyk se stezkou', () => {
  it(
    'průlom u okraje: oba masivy aspoň 60 m nad dnem, okraj nejvyšší, potok pramení v průlomu',
    () => {
      for (const { premium, average } of pairs('mountain-pass', SAMPLE)) {
        expect(reliefOf(premium)).toBeGreaterThan(reliefOf(average) + 60);
        const pass = onlySite(premium, 'pass');
        const side = expectBreach(premium, pass);
        // Potok pramení na témž okraji vedle bodu průlomu.
        const n = premium.size;
        const source = premium.stream[0]!;
        const tile = tileOfWorldPoint(premium, pass.x, pass.z)!;
        const depth = [source.y, n - 1 - source.y, source.x, n - 1 - source.x][side]!;
        expect(depth).toBeLessThan(0.5);
        const gap = side < 2 ? source.x - tile.x : source.y - tile.y;
        expect(Math.abs(gap)).toBeLessThanOrEqual(MOUNTAIN_PASS.trailGapCells + 1);
      }
    },
    TIMEOUT_MS,
  );

  it(
    'dno údolí klesá od průlomu ke vsi o 25–65 m (asi 2–5 %), ves daleko od okraje průlomu',
    () => {
      for (const { premium } of pairs('mountain-pass', SAMPLE)) {
        const pass = onlySite(premium, 'pass');
        const floor = premium.stream[0]!.level;
        const c = village(premium);
        const drop = floor - heightAtWorld(premium, c.x, c.z);
        expect(drop).toBeGreaterThanOrEqual(25);
        expect(drop).toBeLessThanOrEqual(65);
        const distance = Math.hypot(pass.x - c.x, pass.z - c.z);
        expect(distance).toBeGreaterThanOrEqual(
          (PASS_STREAM.villageEdgeCells - 3) * premium.cellSizeM,
        );
        expect(drop / distance).toBeGreaterThanOrEqual(0.015);
        expect(drop / distance).toBeLessThanOrEqual(0.06);
        // Potok teče z průlomu dolů.
        const levels = premium.stream.map((p) => p.level);
        for (let k = 1; k < levels.length; k++) {
          expect(levels[k]!).toBeLessThanOrEqual(levels[k - 1]! + 1e-3);
        }
      }
    },
    TIMEOUT_MS,
  );

  it(
    'stezka vede od okraje k okraji průlomem, k místu vsi nejblíž 150 m, po souši',
    () => {
      for (const { premium } of pairs('mountain-pass', SAMPLE)) {
        const pass = onlySite(premium, 'pass');
        const line = onlySite(premium, 'route').line!;
        const first = line[0]!;
        const last = line.at(-1)!;
        expect(edgeSide(premium, first)).not.toBeNull();
        expect(edgeSide(premium, last)).not.toBeNull();
        expect(Math.hypot(last[0] - first[0], last[1] - first[1])).toBeGreaterThan(500);
        expect(Math.hypot(first[0] - pass.x, first[1] - pass.z)).toBeLessThanOrEqual(
          MOUNTAIN_PASS.routeBreachCells * premium.cellSizeM,
        );
        const c = village(premium);
        expect(lineDistance(line, c.x, c.z)).toBeGreaterThanOrEqual(150);
        for (let i = 0; i + 1 < line.length; i++) {
          for (const [x, z] of along(line[i]!, line[i + 1]!, 5)) {
            expect(surfaceAtWorld(premium, x, z), `${i}`).not.toBe(SURFACE_CODES.water);
          }
        }
        // Ze vsi se ke stezce dojde po souši (průlom je na straně potoka se vsí).
        expect(landConnected(premium, c, pass)).toBe(true);
      }
    },
    TIMEOUT_MS,
  );

  it(
    'ostrožna v ústí na straně vsi: plošina ≥ 4 ha 30–60 m nad potokem, dno údolí a stezka volné',
    () => {
      for (const { premium } of pairs('mountain-pass', SAMPLE)) expectPassHill(premium);
    },
    TIMEOUT_MS,
  );
});

describe('úrodnost typů, které mění terén', () => {
  it(
    'počítá s průměrnou výškou souše průměrné krajiny – kde se terén a voda nezměnily, je úrodnost stejná jako bez typu',
    () => {
      let compared = 0;
      for (let seed = 1; seed <= 3; seed++) {
        const average = generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS);
        // Soutok (průchod 1) vyhloubí řeku do terénu pokusu – zbytek mapy zůstane. Průsmyk generuje
        // terén typu celý znovu (`terrainOptions`), stejná políčka by nenašel (posvátná hora,
        // dřív v tomto testu, zanikla 2. 12. 2026). Úrodnost závisí i na vzdálenosti od vody –
        // srovnávají se jen políčka se stejnou vzdáleností, dál než 20 políček (bez naplavenin
        // a bonusu roviny u vody) a mimo okruh obou míst vsi.
        const premium = generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS, 'confluence');
        const n = average.size;
        const toWater = (l: Landscape): Float32Array =>
          distanceToMask(
            l.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0)),
            n,
          );
        const averageWater = toWater(average);
        const premiumWater = toWater(premium);
        const nearSite = (l: Landscape, x: number, y: number): boolean =>
          Math.hypot(x - l.villageSite.x, y - l.villageSite.y) <= NEAR_SITE_RADIUS_CELLS + 2;
        for (let y = 1; y < n - 1; y++) {
          for (let x = 1; x < n - 1; x++) {
            const k = y * n + x;
            if (averageWater[k] !== premiumWater[k] || averageWater[k]! <= 20) continue;
            if (nearSite(average, x, y) || nearSite(premium, x, y)) continue;
            let same = true;
            for (let dy = -1; dy <= 1 && same; dy++) {
              for (let dx = -1; dx <= 1 && same; dx++) {
                const j = (y + dy) * n + x + dx;
                same = average.heights[j] === premium.heights[j];
              }
            }
            const i = y * n + x;
            if (!same || average.surface[i] !== premium.surface[i]) continue;
            expect(premium.fertility[i], `${seed} (${x}, ${y})`).toBe(average.fertility[i]);
            compared++;
          }
        }
      }
      expect(compared).toBeGreaterThan(1000);
    },
    TIMEOUT_MS,
  );

  it('náběh terénu k průlomu průsmyku (`Terrain.tilt`) úrodnost nepočítá', () => {
    const terrain = generateTerrain(7, 2);
    const surface = generateVegetation(8, terrain, 2);
    const n = terrain.size;
    const tilt = new Float32Array(n * n).map((_, i) => 0.5 * Math.max(0, 60 - (i % n)));
    const tilted = {
      ...terrain,
      heights: terrain.heights.map((h, i) => h + tilt[i]!),
      tilt,
    };
    const mean = meanLandHeight(terrain);
    const plain = computeFertility(9, terrain, surface, 2, mean);
    const withTilt = computeFertility(9, tilted, surface, 2, mean);
    let differ = 0;
    for (let i = 0; i < plain.length; i++) {
      expect(Math.abs(withTilt[i]! - plain[i]!)).toBeLessThanOrEqual(1);
      if (withTilt[i] !== plain[i]) differ++;
    }
    expect(differ).toBeLessThan(20);
  });
});
