import { describe, expect, it } from 'vitest';
import {
  FORT_OVER_WATER,
  checkFortificationPlacement,
  obstaclesOf,
  type Landscape,
  type PlacementVillage,
} from '@bohemia/game';
import { bendPath, bendSimplified, fortLineBend, fortTerrainBlocked } from '../fort-bend';
import type { FortEditPoint } from '../fort-points';

// Ohyb čáry hradby kolem terénu (fortifications.md – Kreslení čáry): přímá spojnice přes místo,
// kde hradba stát nesmí, se nahradí cestou po nejbližším stavitelném terénu.

/** Kruhová překážka o poloměru `r` kolem (x, z). */
const disc =
  (cx: number, cz: number, r: number) =>
  (x: number, z: number): boolean =>
    Math.hypot(x - cx, z - cz) < r;

/** Délka lomené čáry. */
const lengthOf = (line: readonly FortEditPoint[]): number =>
  line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0);

/** Vede lomená čára místem `blocked`? Vzorky po 0,5 m. */
function hits(line: readonly FortEditPoint[], blocked: (x: number, z: number) => boolean): boolean {
  for (let i = 0; i + 1 < line.length; i++) {
    const [p, q] = [line[i]!, line[i + 1]!];
    const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.5);
    for (let k = 0; k <= n; k++) {
      if (blocked(p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n)) return true;
    }
  }
  return false;
}

describe('cesta kolem překážky po mřížce', () => {
  const a: FortEditPoint = [-60, 0];
  const b: FortEditPoint = [60, 0];

  it('volná přímá spojnice nedostane žádný bod navíc', () => {
    expect(bendPath(a, b, () => false)).toEqual({ corners: [], dense: [] });
    // překážka stranou spojnice nevadí
    expect(bendPath(a, b, disc(0, 40, 20))).toEqual({ corners: [], dense: [] });
  });

  it('překážka mezi body: vložené body ji obejdou nejkratší stranou a jen o málo delší cestou', () => {
    const rock = disc(0, 8, 20);
    const path = bendPath(a, b, rock)!;
    expect(path).not.toBeNull();
    expect(path.corners.length).toBeGreaterThan(0);
    expect(path.corners.length).toBeLessThanOrEqual(6);
    for (const middle of [path.corners, path.dense]) {
      const line = [a, ...middle, b];
      expect(hits(line, rock)).toBe(false);
      // střed překážky leží nad spojnicí – kratší cesta vede pod ní
      expect(Math.min(...middle.map((p) => p[1]))).toBeLessThan(-10);
      expect(Math.max(...middle.map((p) => p[1]))).toBeLessThanOrEqual(0);
      expect(lengthOf(line)).toBeLessThan(140);
    }
    // rohů je nejvýš tolik co bodů husté cesty
    expect(path.corners.length).toBeLessThanOrEqual(path.dense.length);
  });

  it('bez cesty v okně (stěna přes celé okno, bod uvnitř překážky) vrátí null', () => {
    expect(bendPath(a, b, (x) => Math.abs(x) < 6)).toBeNull();
    expect(bendPath(a, [0, 0], disc(0, 0, 30))).toBeNull();
  });

  it('konce čáry se berou za volné – čára se smí o překážku opřít', () => {
    // bod b leží na okraji překážky (do kroku mřížky), spojnice jinak volná
    const edge = bendPath(a, [39, 0], disc(60, 0, 22));
    expect(edge).toEqual({ corners: [], dense: [] });
  });

  it('drahé buňky u konce: cesta z nich vyjde nejkratší cestou a dál vede po volné zemi', () => {
    // překážka x −6…6, z −30…30; pás 12 m podél její západní stěny je „drahý“ (jako okolí konce
    // čáry u břehu) – cesta z bodu u stěny napřed vyjde ven, ne podél stěny
    const wall = (x: number, z: number): boolean => Math.abs(x) < 6 && Math.abs(z) < 30;
    const soft = (x: number, z: number): boolean => x < -6 && x > -18 && Math.abs(z) < 28;
    const from: FortEditPoint = [-8, 0];
    const to: FortEditPoint = [60, 0];
    const plain = bendPath(from, to, wall)!;
    const careful = bendPath(from, to, wall, { soft })!;
    /** Kolik m čáry vede drahým pásem (vzorky po 0,5 m). */
    const inSoft = (line: readonly FortEditPoint[]): number => {
      let sum = 0;
      for (let i = 0; i + 1 < line.length; i++) {
        const [p, q] = [line[i]!, line[i + 1]!];
        const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.5);
        for (let k = 0; k < n; k++) {
          if (soft(p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n)) {
            sum += Math.hypot(q[0] - p[0], q[1] - p[1]) / n;
          }
        }
      }
      return sum;
    };
    const carefulLine = [from, ...careful.dense, to];
    expect(hits(carefulLine, wall)).toBe(false);
    // bez drahého pásu vede cesta podél stěny (≈ 30 m pásem), s ním z pásu vyjde rovnou ven
    expect(inSoft([from, ...plain.dense, to])).toBeGreaterThan(25);
    expect(inSoft(carefulLine)).toBeLessThan(18);
  });

  it('zjednodušení vynechá body na přímce a nechá rohy', () => {
    const zigzag: FortEditPoint[] = [
      [0, 0],
      [5, 0.2],
      [10, 0],
      [10, 5],
      [10, 10],
    ];
    expect(bendSimplified(zigzag, 1)).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
    expect(bendSimplified(zigzag.slice(0, 2), 1)).toEqual(zigzag.slice(0, 2));
  });
});

describe('ohyb čáry hradby kolem vody', () => {
  const SIZE = 64;
  const CELL = 15;
  const surface = new Uint8Array(SIZE * SIZE).fill(2);
  // tůň 2 × 5 políček (30 × 75 m) kolem středu krajiny: x −15…15, z −45…30
  for (let y = 29; y <= 33; y++) for (let x = 31; x <= 32; x++) surface[y * SIZE + x] = 0;
  const landscape: Landscape = {
    size: SIZE,
    cellSizeM: CELL,
    heights: new Float32Array(SIZE * SIZE),
    surface,
    fertility: new Uint8Array(SIZE * SIZE).fill(50),
    villageSite: { x: 10, y: 10 },
    stream: [],
    obstacleLayer: null,
  };
  const village: PlacementVillage = { dwellings: [], constructions: [], parts: [] };
  const check = (line: readonly FortEditPoint[]): { ok: boolean; reason: string | null } =>
    checkFortificationPlacement(
      landscape,
      village,
      obstaclesOf(landscape),
      line.map(([x, z]): [number, number] => [x, z]),
      'palisade',
      undefined,
      undefined,
      undefined,
      true,
    );

  it('terén: voda s odstupem, okraj krajiny, louka volná', () => {
    const blocked = fortTerrainBlocked(landscape, village, 8);
    expect(blocked(0, 0)).toBe(true);
    expect(blocked(-20, 0)).toBe(true); // do 8 m od vody
    expect(blocked(-30, 0)).toBe(false);
    expect(blocked(475, 0)).toBe(true); // do 8 m od okraje krajiny
    expect(blocked(200, 200)).toBe(false);
  });

  it('spojnice po louce zůstane přímá', () => {
    const line: FortEditPoint[] = [
      [-120, 100],
      [120, 100],
    ];
    expect(check(line).ok).toBe(true);
    expect(fortLineBend(landscape, village, line, 0, 'palisade')).toBeNull();
  });

  it('spojnice přes vodu se ohne kolem tůně a výsledek projde kontrolou', () => {
    const line: FortEditPoint[] = [
      [-120, 0],
      [120, 0],
    ];
    expect(check(line)).toMatchObject({ ok: false, reason: FORT_OVER_WATER });
    const bent = fortLineBend(landscape, village, line, 0, 'palisade')!;
    expect(bent).not.toBeNull();
    expect(bent[0]).toEqual(line[0]);
    expect(bent[bent.length - 1]).toEqual(line[1]);
    expect(bent.length).toBeGreaterThan(2);
    expect(bent.length).toBeLessThanOrEqual(10);
    expect(check(bent).ok).toBe(true);
    // tůň sahá dál na sever (z −45) než na jih (z 30) – kratší cesta vede jihem
    expect(Math.max(...bent.map((p) => p[1]))).toBeGreaterThan(30);
  });

  it('ohne jen zadanou spojnici delší čáry a ostatní body nechá', () => {
    const line: FortEditPoint[] = [
      [-200, 80],
      [-120, 0],
      [120, 0],
      [200, 80],
    ];
    const bent = fortLineBend(landscape, village, line, 1, 'palisade')!;
    expect(bent.slice(0, 2)).toEqual(line.slice(0, 2));
    expect(bent.slice(-2)).toEqual(line.slice(-2));
    expect(bent.length).toBeGreaterThan(4);
    expect(check(bent).ok).toBe(true);
    // spojnice mimo vodu se neohýbá
    expect(fortLineBend(landscape, village, line, 0, 'palisade')).toBeNull();
    expect(fortLineBend(landscape, village, line, 3, 'palisade')).toBeNull();
  });

  it('konec čáry u břehu (blíž než vyhrazený pás): čára se ohne a projde kontrolou', () => {
    // bod 5 m od západního břehu tůně, druhý za tůní – přímá spojnice vede přes vodu
    const line: FortEditPoint[] = [
      [-20, -5],
      [120, -5],
    ];
    expect(check(line)).toMatchObject({ ok: false, reason: FORT_OVER_WATER });
    const bent = fortLineBend(landscape, village, line, 0, 'palisade');
    expect(bent).not.toBeNull();
    expect(bent![0]).toEqual(line[0]);
    expect(check(bent!).ok).toBe(true);
  });

  it('bod uprostřed vody: cesta není, čára zůstane a chybu ukáže kontrola', () => {
    const line: FortEditPoint[] = [
      [-120, 0],
      [0, 0],
    ];
    expect(fortLineBend(landscape, village, line, 0, 'palisade')).toBeNull();
    expect(check(line)).toMatchObject({ ok: false, reason: FORT_OVER_WATER });
  });
});
