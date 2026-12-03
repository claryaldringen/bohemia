import { describe, expect, it } from 'vitest';
import { checkBand } from '../band';
import { generateLandscapeAttempt } from '../generate';
import { CLIMB_SLOPE, SLOPE_GRID_PER_TILE, slopeGrid } from '../steep';
import { STREAM_CONFLUENCE } from '../stream-confluence';
import { streamCenterline } from '../stream-geometry';
import { CURRENT_LAYER_VERSIONS, promontoriesOf, SURFACE_CODES, type Landscape } from '../types';
import { neckWallM } from './castle-site';

// Soutok potoků s ostrožnou (landscape.md – Místa pro hrad v průměrné krajině).

/** Seedy, kde má krajina na první pokus soutok (změřeno 2. 12. 2026). */
const SITES = [23, 26, 44, 61];
const maps = SITES.map((seed) => ({
  seed,
  l: generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS),
}));

/** Soutok se širokým dnem klínu – bok plošiny se zvedá nad dno údolí (změřeno 2. 12. 2026). */
const WIDE_FLOOR = [40, 278].map((seed) => ({
  seed,
  l: generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS),
}));

function spurOf(l: Landscape): ReturnType<typeof promontoriesOf>[number] {
  const p = promontoriesOf(l).find((q) => q.kind === 'stream-confluence');
  if (!p) throw new Error('bez ostrožny soutoku');
  return p;
}

/** Dojde vesničan ze vsi na plošinu – po mřížce sklonu do `CLIMB_SLOPE`, vodou jen brodem? */
function reachable(l: Landscape): boolean {
  const p = spurOf(l);
  const per = SLOPE_GRID_PER_TILE;
  const n = (l.size - 1) * per + 1;
  const slope = slopeGrid(l);
  const waters = streamCenterline(l);
  const half = (l.size * l.cellSizeM) / 2;
  const passable = (g: number): boolean => {
    if (slope[g]! > CLIMB_SLOPE) return false;
    const gi = g % n;
    const gj = Math.floor(g / n);
    const tile = Math.round(gj / per) * l.size + Math.round(gi / per);
    if (l.surface[tile] !== SURFACE_CODES.water) return true;
    const x = -half + (gi / per + 0.5) * l.cellSizeM;
    const z = -half + (gj / per + 0.5) * l.cellSizeM;
    return waters.nearest(x, z).shallow > 0.5;
  };
  const start = l.villageSite.y * per * n + l.villageSite.x * per;
  const goal = Math.round(p.center.y * per) * n + Math.round(p.center.x * per);
  const seen = new Uint8Array(n * n);
  const queue = [start];
  seen[start] = 1;
  for (let q = 0; q < queue.length; q++) {
    const g = queue[q]!;
    if (g === goal) return true;
    const gi = g % n;
    const gj = Math.floor(g / n);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const a = gi + dx;
        const b = gj + dy;
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const m = b * n + a;
        if (seen[m] || !passable(m)) continue;
        seen[m] = 1;
        queue.push(m);
      }
    }
  }
  return false;
}

describe('soutok potoků s ostrožnou (průměrná krajina)', () => {
  it('přítok od okraje mapy do potoka, užší než potok, s brodem; nikdy se smyčkou', () => {
    for (const { seed, l } of maps) {
      const t = l.tributary;
      expect(t, `seed ${seed}`).toBeDefined();
      const first = t![0]!;
      const last = t!.at(-1)!;
      expect(Math.min(first.x, first.y, l.size - 1 - first.x, l.size - 1 - first.y)).toBeLessThan(
        1.5,
      );
      const toStream = Math.min(...l.stream.map((p) => Math.hypot(p.x - last.x, p.y - last.y)));
      expect(toStream, `seed ${seed}`).toBeLessThan(1);
      const width = (line: readonly { halfWidthLeft: number; halfWidthRight: number }[]): number =>
        line.reduce((sum, p) => sum + p.halfWidthLeft + p.halfWidthRight, 0) / line.length;
      expect(width(t!), `seed ${seed}`).toBeLessThan(width(l.stream));
      expect(
        t!.some((p) => p.shallow),
        `seed ${seed}`,
      ).toBe(true);
      // hladina po proudu nestoupá a v soutoku je aspoň hladina potoka
      for (let k = 1; k < t!.length; k++)
        expect(t![k]!.level).toBeLessThanOrEqual(t![k - 1]!.level + 1e-6);
      expect(
        promontoriesOf(l).map((p) => p.kind),
        `seed ${seed}`,
      ).toEqual(['stream-confluence']);
    }
  });

  it('ostrožna 0,5–2 ha, 13–25 m nad vodou v soutoku, se šíjí', () => {
    for (const { seed, l } of maps) {
      const p = spurOf(l);
      expect(p.areaHa, `seed ${seed}`).toBeGreaterThanOrEqual(STREAM_CONFLUENCE.areaHa[0]);
      expect(p.areaHa, `seed ${seed}`).toBeLessThanOrEqual(STREAM_CONFLUENCE.areaHa[1]);
      expect(p.heightM, `seed ${seed}`).toBeGreaterThanOrEqual(STREAM_CONFLUENCE.heightM[0]);
      // Nad nejvyšším dnem údolí u paty aspoň `minFlankM` – plošina smí být nad 21 m.
      expect(p.heightM, `seed ${seed}`).toBeLessThanOrEqual(25);
      const neck = Math.hypot(p.neck[0].x - p.neck[1].x, p.neck[0].y - p.neck[1].y);
      expect(neck, `seed ${seed}`).toBeGreaterThan(1);
      expect(neck, `seed ${seed}`).toBeLessThan(8);
    }
  });

  it('plošinu uzavře neprůchodný svah a hradba přes šíji do 60 m', () => {
    // 40 a 278 – široké dno klínu nad soutokem (dřív jen nízký bok, svah plošinu neuzavřel)
    for (const { seed, l } of [...maps, ...WIDE_FLOOR]) {
      const wall = neckWallM(l, spurOf(l));
      expect(wall, `seed ${seed}`).not.toBeNull();
      expect(wall!, `seed ${seed}`).toBeLessThanOrEqual(60);
    }
  });

  it('šíje průchozí – ze vsi se na plošinu dojde (brodem a po svahu do CLIMB_SLOPE)', () => {
    for (const { seed, l } of maps) expect(reachable(l), `seed ${seed}`).toBe(true);
  });

  it('mapy se soutokem v pásmu srovnatelnosti; dotazy na vodu znají přítok', () => {
    for (const { seed, l } of maps) {
      expect(checkBand(l, CURRENT_LAYER_VERSIONS).failures, `seed ${seed}`).toEqual([]);
      const mid = l.tributary![Math.floor(l.tributary!.length / 2)]!;
      const half = (l.size * l.cellSizeM) / 2;
      const near = streamCenterline(l).nearest(
        -half + (mid.x + 0.5) * l.cellSizeM,
        -half + (mid.y + 0.5) * l.cellSizeM,
      );
      expect(near.distance, `seed ${seed}`).toBeLessThan(1);
    }
  });
});
