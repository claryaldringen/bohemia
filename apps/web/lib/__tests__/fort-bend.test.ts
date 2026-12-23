import { describe, expect, it } from 'vitest';
import {
  FORT_OUTSIDE,
  FORT_OVER_OUTCROP,
  FORT_OVER_WATER,
  FORT_TOO_STEEP,
  checkFortificationPlacement,
  obstaclesOf,
  packObstacles,
  rememberObstacles,
  type FortKind,
  type Landscape,
  type ObstaclePlacement,
  type PlacementVillage,
} from '@bohemia/game';
import { fortLineFlipped, fortPointsPlacement } from '../build-items';
import {
  FORT_BEND_REASONS,
  bendPath,
  bendRounded,
  bendSimplified,
  fortLineBend,
  fortTerrainBlocked,
} from '../fort-bend';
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
    expect(bendPath(a, b, () => false)).toEqual({ corners: [], dense: [], grid: [] });
    // překážka stranou spojnice nevadí
    expect(bendPath(a, b, disc(0, 40, 20))).toEqual({ corners: [], dense: [], grid: [] });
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
    expect(edge).toEqual({ corners: [], dense: [], grid: [] });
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

/** Louka 64 × 64 políček po 15 m; `water` – tůň x −15…15, z −45…30; `rocks` – skalní výchozy. */
function meadow(water: boolean, rocks: readonly (readonly [number, number])[] = []): Landscape {
  const SIZE = 64;
  const surface = new Uint8Array(SIZE * SIZE).fill(2);
  if (water) {
    for (let y = 29; y <= 33; y++) for (let x = 31; x <= 32; x++) surface[y * SIZE + x] = 0;
  }
  const landscape: Landscape = {
    size: SIZE,
    cellSizeM: 15,
    heights: new Float32Array(SIZE * SIZE),
    surface,
    fertility: new Uint8Array(SIZE * SIZE).fill(50),
    villageSite: { x: 10, y: 10 },
    stream: [],
    obstacleLayer: null,
  };
  const placements = rocks.map(([x, z], i): ObstaclePlacement => ({
    id: i + 1,
    kind: 'outcrop',
    look: 'rock-ridge',
    x,
    z,
    rotation: 0,
    scale: 1,
  }));
  rememberObstacles(landscape, packObstacles(placements, SIZE, 15));
  return landscape;
}

const EMPTY: PlacementVillage = { dwellings: [], constructions: [], parts: [] };

const checkLine = (
  landscape: Landscape,
  line: readonly FortEditPoint[],
  kind: FortKind,
  village: PlacementVillage = EMPTY,
): { ok: boolean; reason: string | null } =>
  checkFortificationPlacement(
    landscape,
    village,
    obstaclesOf(landscape),
    line.map(([x, z]): [number, number] => [x, z]),
    kind,
    undefined,
    undefined,
    undefined,
    true,
  );

/** Skalní ostroh – výchozy po 5 m v pásu x −5…5, z −20…20 (výchoz má poloměr 3 m). */
const SPUR: [number, number][] = [];
for (let z = -20; z <= 20; z += 5) for (let x = -5; x <= 5; x += 5) SPUR.push([x, z]);

describe('ohyb čáry hradby kolem skalního výchozu', () => {
  const landscape = meadow(false, SPUR);

  it('terén: výchoz s odstupem, louka volná', () => {
    const blocked = fortTerrainBlocked(landscape, EMPTY, 8);
    expect(blocked(0, 0)).toBe(true);
    expect(blocked(-15, 0)).toBe(true); // 10 m od středu krajního výchozu, poloměr 3 + odstup 8
    expect(blocked(-17, 0)).toBe(false);
    expect(blocked(0, 32)).toBe(false);
  });

  it('výchozy mezi dvěma body: čára se ohne kolem ostrohu a výsledek projde kontrolou', () => {
    const line: FortEditPoint[] = [
      [-120, 0],
      [120, 0],
    ];
    expect(checkLine(landscape, line, 'palisade')).toMatchObject({
      ok: false,
      reason: FORT_OVER_OUTCROP,
    });
    const bent = fortLineBend(landscape, EMPTY, line, 0, 'palisade')!;
    expect(bent).not.toBeNull();
    expect(bent[0]).toEqual(line[0]);
    expect(bent[bent.length - 1]).toEqual(line[1]);
    expect(bent.length).toBeGreaterThan(2);
    expect(bent.length).toBeLessThanOrEqual(10);
    expect(checkLine(landscape, bent, 'palisade').ok).toBe(true);
    // ohyb vede kolem ostrohu – nejdál od přímky aspoň za jeho konec (z ±20 + poloměr)
    expect(Math.max(...bent.map((p) => Math.abs(p[1])))).toBeGreaterThan(23);
  });

  it('konec čáry opřený o ostroh (4 m od skály): čára se ohne a projde kontrolou', () => {
    const line: FortEditPoint[] = [
      [-12, 0],
      [100, 10],
    ];
    expect(checkLine(landscape, line, 'palisade').reason).toBe(FORT_OVER_OUTCROP);
    const bent = fortLineBend(landscape, EMPTY, line, 0, 'palisade')!;
    expect(bent).not.toBeNull();
    expect(bent[0]).toEqual(line[0]);
    expect(checkLine(landscape, bent, 'palisade').ok).toBe(true);
  });

  it('výchozy přes celou šířku krajiny: čára zůstane a chyba taky', () => {
    const wall: [number, number][] = [];
    for (let z = -478; z <= 478; z += 4) wall.push([0, z]);
    const across = meadow(false, wall);
    const line: FortEditPoint[] = [
      [-120, 0],
      [120, 0],
    ];
    expect(fortLineBend(across, EMPTY, line, 0, 'palisade')).toBeNull();
    expect(checkLine(across, line, 'palisade')).toMatchObject({
      ok: false,
      reason: FORT_OVER_OUTCROP,
    });
  });
});

describe('ohyb čáry hradby kolem srázu', () => {
  // stolová hora uprostřed louky: políčka 31–32 × 29–33 o 20 m výš – její boky jsou neprůchodný sráz
  const landscape = meadow(false);
  for (let y = 29; y <= 33; y++) for (let x = 31; x <= 32; x++) landscape.heights[y * 64 + x] = 20;
  const line: FortEditPoint[] = [
    [-150, 0],
    [150, 0],
  ];

  it('terén: bok hory je sráz, louka volná', () => {
    const blocked = fortTerrainBlocked(landscape, EMPTY, 2.5);
    expect(blocked(-22, 0)).toBe(true);
    expect(blocked(-150, 0)).toBe(false);
    expect(blocked(0, 150)).toBe(false);
  });

  it('spojnice přes sráz se ohne kolem hory a výsledek projde kontrolou', () => {
    expect(checkLine(landscape, line, 'palisade')).toMatchObject({
      ok: false,
      reason: FORT_TOO_STEEP,
    });
    const bent = fortLineBend(landscape, EMPTY, line, 0, 'palisade')!;
    expect(bent).not.toBeNull();
    expect(bent.length).toBeGreaterThan(2);
    expect(checkLine(landscape, bent, 'palisade').ok).toBe(true);
  });
});

describe('důvody, na které ohyb reaguje', () => {
  const landscape = meadow(true);
  const line: FortEditPoint[] = [
    [-120, 0],
    [120, 0],
  ];

  it('seznam: voda, sráz, skalní výchoz, okraj krajiny', () => {
    expect(FORT_BEND_REASONS).toEqual([
      FORT_OVER_WATER,
      FORT_TOO_STEEP,
      FORT_OVER_OUTCROP,
      FORT_OUTSIDE,
    ]);
  });

  it('důvod ze seznamu ohyb spustí, důvod mimo seznam ne', () => {
    expect(checkLine(landscape, line, 'palisade').reason).toBe(FORT_OVER_WATER);
    expect(fortLineBend(landscape, EMPTY, line, 0, 'palisade')).not.toBeNull();
    const only = (reasons: readonly string[]): FortEditPoint[] | null =>
      fortLineBend(landscape, EMPTY, line, 0, 'palisade', { reasons });
    expect(only([FORT_OVER_WATER])).not.toBeNull();
    // kontrola vrací vodu – seznam bez ní (jen výchoz, nebo důvod, který ohyb nezná) neohýbá
    expect(only([FORT_OVER_OUTCROP])).toBeNull();
    expect(only(['Hradba nesmí stát na srázu.'])).toBeNull();
    expect(only([])).toBeNull();
  });
});

describe('ohyb širokých hradeb (nejmenší poloměr ohybu)', () => {
  const KINDS: FortKind[] = ['fence', 'palisade', 'walkway', 'crib', 'chamber', 'rampart'];
  const pond = meadow(true);
  const spur = meadow(false, SPUR);
  const CASES: [string, Landscape, FortEditPoint[]][] = [
    [
      'tůň uprostřed',
      pond,
      [
        [-120, 0],
        [120, 0],
      ],
    ],
    [
      'tůň, krátká spojnice',
      pond,
      [
        [-50, 0],
        [50, 0],
      ],
    ],
    [
      'konec u břehu',
      pond,
      [
        [-20, -5],
        [120, -5],
      ],
    ],
    [
      'ostroh uprostřed',
      spur,
      [
        [-120, 0],
        [120, 0],
      ],
    ],
    [
      'ostroh, krátká spojnice',
      spur,
      [
        [-40, 3],
        [40, -3],
      ],
    ],
    [
      'ostroh šikmo',
      spur,
      [
        [-80, -60],
        [70, 50],
      ],
    ],
    [
      'konec u ostrohu',
      spur,
      [
        [-12, 0],
        [100, 10],
      ],
    ],
  ];

  it('všechny druhy se ohnou kolem tůně i ostrohu', () => {
    const failed: string[] = [];
    for (const [name, landscape, line] of CASES) {
      for (const kind of KINDS) {
        expect(checkLine(landscape, line, kind).ok, `${name} – ${kind} přímo`).toBe(false);
        const bent = fortLineBend(landscape, EMPTY, line, 0, kind);
        if (!bent || !checkLine(landscape, bent, kind).ok) failed.push(`${name} – ${kind}`);
      }
    }
    expect(failed).toEqual([]);
  });

  it('komorová s koncem 4 m od skály: projde až cesta se zaoblenými rohy', () => {
    const line = CASES.find(([name]) => name === 'konec u ostrohu')![2];
    const bent = fortLineBend(spur, EMPTY, line, 0, 'chamber')!;
    expect(checkLine(spur, bent, 'chamber').ok).toBe(true);
    expect(bent[0]).toEqual(line[0]);
    expect(bent[bent.length - 1]).toEqual(line[1]);
    // od konce u skály vede čára od ní (na západ) a žádný bod se neopakuje
    expect(bent[1]![0]).toBeLessThan(line[0]![0] - 2);
    for (let i = 1; i < bent.length; i++) {
      expect(
        Math.hypot(bent[i]![0] - bent[i - 1]![0], bent[i]![1] - bent[i - 1]![1]),
      ).toBeGreaterThan(1);
    }
    // oblouk je z víc bodů než roh cesty užší hradby (hrazená 9 bodů)
    expect(bent.length).toBeGreaterThan(9);
    expect(bent.length).toBeLessThanOrEqual(20);
  });
});

describe('zaoblení rohů lomené čáry', () => {
  const corner: FortEditPoint[] = [
    [0, 0],
    [40, 0],
    [40, 40],
  ];

  it('pravoúhlý roh nahradí oblouk daného poloměru, konce zůstanou', () => {
    const rounded = bendRounded(corner, 10, 4);
    expect(rounded[0]).toEqual([0, 0]);
    expect(rounded[rounded.length - 1]).toEqual([40, 40]);
    const arc = rounded.slice(1, -1);
    // čtvrtkruh 15,7 m po nejvýš 4 m = 4 kroky, 5 bodů; střed (30, 10)
    expect(arc).toHaveLength(5);
    for (const p of arc) expect(Math.hypot(p[0] - 30, p[1] - 10)).toBeCloseTo(10, 9);
    expect(arc[0]![0]).toBeCloseTo(30, 9);
    expect(arc[0]![1]).toBeCloseTo(0, 9);
    expect(arc[4]![0]).toBeCloseTo(40, 9);
    expect(arc[4]![1]).toBeCloseTo(10, 9);
    // zatáčka na druhou stranu vyjde zrcadlově
    const mirror = bendRounded(
      corner.map(([x, z]): FortEditPoint => [x, -z]),
      10,
      4,
    );
    expect(mirror).toHaveLength(rounded.length);
    mirror.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(rounded[i]![0], 9);
      expect(p[1]).toBeCloseTo(-rounded[i]![1], 9);
    });
  });

  it('krátké rameno poloměr zmenší; bod na přímce vypadne', () => {
    // rameno ke konci čáry 6 m smí oblouk zabrat celé – poloměr 6 m místo 10
    const short: FortEditPoint[] = [
      [34, 0],
      [40, 0],
      [40, 40],
    ];
    const arc = bendRounded(short, 10, 4).slice(1, -1);
    for (const p of arc) expect(Math.hypot(p[0] - 34, p[1] - 6)).toBeCloseTo(6, 9);
    // oblouk začíná v prvním bodě čáry – ten se neopakuje
    expect(Math.hypot(arc[0]![0] - 34, arc[0]![1])).toBeGreaterThan(1);
    // mezi dvěma rohy má každý jen půl společného ramene
    const zigzag: FortEditPoint[] = [
      [0, 0],
      [40, 0],
      [40, 10],
      [80, 10],
    ];
    const both = bendRounded(zigzag, 10, 4);
    expect(both.some((p) => Math.abs(p[0] - 40) < 1e-9 && Math.abs(p[1] - 5) < 1e-9)).toBe(true);
    expect(
      bendRounded(
        [
          [0, 0],
          [20, 0],
          [40, 0],
        ],
        10,
        4,
      ),
    ).toEqual([
      [0, 0],
      [40, 0],
    ]);
    expect(bendRounded([corner[0]!, corner[1]!], 10, 4)).toEqual([corner[0], corner[1]]);
  });
});

describe('strana pásu – čára v pořadí, v jakém ji založí server', () => {
  const landscape = meadow(true);
  const north: PlacementVillage = {
    ...EMPTY,
    dwellings: [{ type: 'zemnice', position: { x: 0, z: 200, rotation: 0 } }],
  };
  const south: PlacementVillage = {
    ...EMPTY,
    dwellings: [{ type: 'zemnice', position: { x: 0, z: -200, rotation: 0 } }],
  };
  // val 10 m severně od tůně (břeh z 30); vyhrazený pás valu 15 m leží celý vpravo ve směru bodů
  const eastward: FortEditPoint[] = [
    [-120, 40],
    [120, 40],
  ];
  const westward: FortEditPoint[] = [
    [120, 40],
    [-120, 40],
  ];

  it('čára se obrátí vnitřkem k obydlím; bez obydlí pořadí zůstane', () => {
    // směrem na východ je vpravo jih (pás k tůni), směrem na západ sever
    expect(checkLine(landscape, eastward, 'rampart').reason).toBe(FORT_OVER_WATER);
    expect(checkLine(landscape, westward, 'rampart').ok).toBe(true);
    expect(fortLineFlipped(landscape, north, eastward, 'rampart')).toBe(true);
    expect(fortLineFlipped(landscape, north, westward, 'rampart')).toBe(false);
    expect(fortLineFlipped(landscape, south, eastward, 'rampart')).toBe(false);
    expect(fortLineFlipped(landscape, south, westward, 'rampart')).toBe(true);
    expect(fortLineFlipped(landscape, EMPTY, eastward, 'rampart')).toBe(false);
    // při tažení bodu (bez uzávěry) platí strana poslední spočítané čáry téhož druhu
    expect(fortLineFlipped(landscape, north, eastward, 'rampart')).toBe(true);
    expect(fortLineFlipped(landscape, north, eastward, 'rampart', undefined, true)).toBe(true);
    expect(fortLineFlipped(landscape, north, eastward, 'palisade', undefined, true)).toBe(false);
  });

  it('náhled nezávisí na směru kreslení – rozhoduje strana vnitřku', () => {
    const preview = (village: PlacementVillage, line: FortEditPoint[]): string | null => {
      const { check } = fortPointsPlacement(
        landscape,
        village,
        line,
        'rampart',
        100_000,
        undefined,
        {
          open: true,
        },
      );
      return check.ok ? null : check.reason;
    };
    // ves na severu: pás valu vede od tůně – projde oběma směry
    expect(preview(north, eastward)).toBeNull();
    expect(preview(north, westward)).toBeNull();
    // ves na jihu (za tůní): pás valu padne do vody – neprojde oběma směry
    expect(preview(south, eastward)).toBe(FORT_OVER_WATER);
    expect(preview(south, westward)).toBe(FORT_OVER_WATER);
  });

  it('ohyb kontroluje spojnici ve směru serveru', () => {
    const flipped = (line: readonly FortEditPoint[]): boolean =>
      fortLineFlipped(landscape, north, line, 'rampart');
    // v pořadí kliků by pás padl do vody a čára by se zbytečně ohnula; server ji obrátí – neohýbá se
    expect(fortLineBend(landscape, north, eastward, 0, 'rampart')).not.toBeNull();
    expect(fortLineBend(landscape, north, eastward, 0, 'rampart', { flipped })).toBeNull();
    // ves na jihu: i po obrácení vede pás vodou – čára se ohne a výsledek projde v pořadí serveru
    const toSouth = (line: readonly FortEditPoint[]): boolean =>
      fortLineFlipped(landscape, south, line, 'rampart');
    const bent = fortLineBend(landscape, south, westward, 0, 'rampart', { flipped: toSouth })!;
    expect(bent).not.toBeNull();
    expect(bent[0]).toEqual(westward[0]);
    const ordered = toSouth(bent) ? [...bent].reverse() : bent;
    expect(checkLine(landscape, ordered, 'rampart', south).ok).toBe(true);
  });
});
