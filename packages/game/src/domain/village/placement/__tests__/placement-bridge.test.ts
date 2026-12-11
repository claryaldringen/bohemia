import { describe, expect, it } from 'vitest';
import {
  CLIMB_SLOPE,
  browserPrecision,
  CURRENT_LAYER_VERSIONS,
  generateAcceptedLandscape,
  generateLandscape,
  generateLandscapeAttempt,
  length2,
  obstaclesOf,
  PREMIUM_LAYER_VERSION,
  slopeAtWorld,
  transferPrecision,
  watercourses,
  type Landscape,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
  type StreamCenterPoint,
} from '../../../landscape';
import { BRIDGE_TURN_MAX_DEG, bridgeLengthM } from '../../rules/rules-bridges';
import { bridgeFootprint } from '../../bridges/bridge-footprint';
import { OVERLAPS_BRIDGE, OVERLAPS_DWELLING } from '../placement-land';
import { checkPierPlacement } from '../placement-pier';
import type { PlacementVillage } from '../placement-types';
import {
  BRIDGE_ONLY_OVER_WATER,
  BRIDGE_STEEP_BANK,
  BRIDGE_TWO_STREAMS,
  bridgeSpanAt,
  checkBridgePlacement,
  type BridgeSpan,
} from '../placement-bridge';

// Umístění mostu (bridges.md; plán Mosty, mýto a karavany – Úloha 9, Rozhodnutí plánu 12): jeden
// klik na vodu, osa kolmo k toku, konce na prvním suchém bodu obou břehů – na skutečných krajinách.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const PREMIUM2: LayerVersions = { ...SKELETON, premium: PREMIUM_LAYER_VERSION };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
const slice = (...rivers: SkeletonRiverPort[]): SkeletonSlice => ({ world: 1, rivers, trails: [] });
const ROVNE = slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out'));
const SOUTOK = slice(port('N', 50, 40, 'in'), port('E', 64, 25, 'in'), port('S', 80, 45, 'out'));

/** Průměrná krajina s potokem. */
const plain = generateAcceptedLandscape(42).landscape;
/** Rovná řeka kostry 35 m. */
const straight = generateLandscape(1, SKELETON, undefined, ROVNE);
/** Soutok řek kostry – hlavní tok a přítok z východu. */
const confluence = generateLandscape(1, SKELETON, undefined, SOUTOK);
/** Soutok potoků (přítok potoka – `Landscape.tributary`). */
const streams = generateLandscapeAttempt(40, CURRENT_LAYER_VERSIONS);
/** Řeka prémie verze 1 (`Landscape.river`). */
const premium = generateLandscape(42, CURRENT_LAYER_VERSIONS, 'confluence');
/** Říční niva na kostře (slepé rameno, rameno kolem ostrova, terasa nad řekou). */
const floodplain = generateLandscapeAttempt(2, PREMIUM2, 'river-floodplain', {
  world: 1,
  rivers: [port('N', 60, 35, 'in'), port('S', 70, 35, 'out')],
  trails: [
    { side: 'W', at: 40 },
    { side: 'E', at: 90 },
  ],
});

/**
 * Body osy toku `course` v desetinách délky (bez konců u okraje mapy) – osa, jak ji vidí prohlížeč
 * (`browserPrecision`), kde hráč kliká: most se počítá s přesností prohlížeče a bod osy plné
 * přesnosti je od ní o zlomek mm (v ostrém oblouku řeky prémie pak klik padne na druhý úsek).
 */
function along(l: Landscape, course: number): StreamCenterPoint[] {
  const points = watercourses(browserPrecision(l))[course]!.line.points;
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].map(
    (k) => points[Math.floor((k / 10) * (points.length - 1))]!,
  );
}

/** Je bod ve vodě některého toku? */
function wet(l: Landscape, x: number, z: number): boolean {
  return watercourses(l).some((c) => c.line.nearest(x, z).bankDistance < 0);
}

const EMPTY: PlacementVillage = { dwellings: [], constructions: [], parts: [] };

describe('bridgeSpanAt', () => {
  it('potok: most přes šířku vody, konce na suchu, uprostřed voda', () => {
    for (const p of along(plain, 0)) {
      const span = bridgeSpanAt(plain, p.x, p.z, 0)!;
      expect(span.over).toBe('stream');
      const width = p.halfLeft + p.halfRight;
      // kolmo k toku přes osu – most je široký jako voda, nahoru na celé metry
      expect(span.lengthM).toBeGreaterThanOrEqual(Math.floor(width));
      expect(span.lengthM).toBeLessThanOrEqual(Math.ceil(width) + 2);
      expect(span.lengthM).toBe(bridgeLengthM(span.ends));
      const [a, b] = span.ends;
      expect(wet(plain, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)).toBe(true);
      // konec na prvním suchém bodu (na cm), kousek blíž k vodě je voda
      for (const [end, other] of [
        [a, b],
        [b, a],
      ] as const) {
        const len = length2(other[0] - end[0], other[1] - end[1]);
        const toward = (m: number): [number, number] => [
          end[0] + ((other[0] - end[0]) / len) * m,
          end[1] + ((other[1] - end[1]) / len) * m,
        ];
        expect(wet(plain, ...toward(-0.02))).toBe(false);
        expect(wet(plain, ...toward(0.05))).toBe(true);
      }
    }
  });

  it('přítok potoka: menší potok pár metrů', () => {
    const lengths = along(streams, 1).map((p) => bridgeSpanAt(streams, p.x, p.z, 0)!.lengthM);
    expect(Math.min(...lengths)).toBeLessThan(15);
  });

  it('řeka kostry 25–45 m, řeka prémie taky', () => {
    for (const [l, course] of [
      [straight, 1],
      [confluence, 1],
      [premium, 1],
    ] as const) {
      for (const p of along(l, course)) {
        const span = bridgeSpanAt(l, p.x, p.z, 0)!;
        expect(span.over).toBe('river');
        if (checkBridgePlacement(l, null, span).reason === BRIDGE_TWO_STREAMS) continue;
        expect(span.lengthM).toBeGreaterThanOrEqual(25);
        expect(span.lengthM).toBeLessThanOrEqual(50);
      }
    }
  });

  it('natočení jen ± 15° od kolmice – šikmý most je delší, víc se ořízne', () => {
    const p = along(straight, 1)[4]!;
    const square = bridgeSpanAt(straight, p.x, p.z, 0)!;
    const turned = bridgeSpanAt(straight, p.x, p.z, BRIDGE_TURN_MAX_DEG)!;
    expect(turned.lengthM).toBeGreaterThanOrEqual(square.lengthM);
    expect(bridgeSpanAt(straight, p.x, p.z, 40)).toEqual(turned);
    expect(bridgeSpanAt(straight, p.x, p.z, -40)).toEqual(
      bridgeSpanAt(straight, p.x, p.z, -BRIDGE_TURN_MAX_DEG),
    );
  });

  it('suchá země a neplatný bod – bez mostu', () => {
    expect(bridgeSpanAt(plain, 0, 0, 0)).toBeNull();
    expect(checkBridgePlacement(plain, null, null).reason).toBe(BRIDGE_ONLY_OVER_WATER);
    expect(bridgeSpanAt(plain, NaN, 0, 0)).toBeNull();
    const p = along(plain, 0)[4]!;
    expect(bridgeSpanAt(plain, p.x, p.z, NaN)).toBeNull();
  });

  it('stejný vstup – stejný výsledek (i na znovu vygenerované krajině)', () => {
    const again = generateLandscape(1, SKELETON, undefined, ROVNE);
    for (const p of along(straight, 1)) {
      const span = bridgeSpanAt(straight, p.x, p.z, 15);
      expect(bridgeSpanAt(again, p.x, p.z, 15)).toEqual(span);
      expect(checkBridgePlacement(again, null, span)).toEqual(
        checkBridgePlacement(straight, null, span),
      );
    }
  });

  it('server (plná přesnost) i prohlížeč (transferPrecision) spočítají z kliku tentýž most', () => {
    for (const l of [straight, plain, streams]) {
      const browser = transferPrecision(l);
      const obstacles = obstaclesOf(l);
      let checked = 0;
      for (const course of watercourses(browser)) {
        const points = course.line.points;
        for (let i = 0; i + 1 < points.length; i += 2) {
          const p = points[i]!;
          const q = points[i + 1]!;
          // klik přesně na bod osy (e2e `bridgeSite`) i mezi body
          for (const [x, z] of [
            [p.x, p.z],
            [(p.x + q.x) / 2 + 0.37, (p.z + q.z) / 2 - 0.21],
          ] as const) {
            const span = bridgeSpanAt(browser, x, z, 0);
            expect(bridgeSpanAt(l, x, z, 0)).toEqual(span);
            if (span && i % 8 === 0) {
              expect(checkBridgePlacement(l, null, span, obstacles)).toEqual(
                checkBridgePlacement(browser, null, span, obstacles),
              );
              checked++;
            }
          }
        }
      }
      expect(checked).toBeGreaterThan(0);
    }
  });
});

describe('checkBridgePlacement', () => {
  it('přes potok i řeku na volném břehu přijato', () => {
    for (const [l, course] of [
      [plain, 0],
      [straight, 1],
      [premium, 1],
    ] as const) {
      const results = along(l, course).map((p) =>
        checkBridgePlacement(l, EMPTY, bridgeSpanAt(l, p.x, p.z, 0)),
      );
      expect(results.filter((r) => r.ok).length).toBeGreaterThanOrEqual(6);
    }
  });

  it('bez vody pod osou odmítnuto', () => {
    const span: BridgeSpan = {
      ends: [
        [0, 0],
        [10, 0],
      ],
      lengthM: 10,
      over: 'stream',
    };
    expect(wet(plain, 0, 0) || wet(plain, 5, 0) || wet(plain, 10, 0)).toBe(false);
    expect(checkBridgePlacement(plain, null, span).reason).toBe(BRIDGE_ONLY_OVER_WATER);
  });

  it('soutok – dva toky pod osou odmítnuty (řeky kostry i potoky)', () => {
    for (const l of [confluence, streams]) {
      const mouth = watercourses(l)
        .at(-1)!
        .line.points.slice(-6)
        .map((p) => checkBridgePlacement(l, null, bridgeSpanAt(l, p.x, p.z, 0)).reason);
      expect(mouth).toContain(BRIDGE_TWO_STREAMS);
    }
  });

  it('konec pod neprůchodným svahem odmítnut (terasa nivy)', () => {
    const refused = [1, 2, 3].flatMap((course) =>
      along(floodplain, course)
        .map((p) => bridgeSpanAt(floodplain, p.x, p.z, 0)!)
        .filter(
          (span) => checkBridgePlacement(floodplain, null, span).reason === BRIDGE_STEEP_BANK,
        ),
    );
    expect(refused.length).toBeGreaterThan(0);
    for (const span of refused) {
      const check = checkBridgePlacement(floodplain, null, span);
      const end = check.where!.points![0]!;
      // místo problému je konec mostu a hned za ním (na břehu) je sklon nad mezí
      expect(span.ends.some(([x, z]) => x === end.x && z === end.z)).toBe(true);
      expect(slopeAtWorld(floodplain, end.x, end.z)).toBeGreaterThan(CLIMB_SLOPE);
    }
  });

  it('přes jiný most (stojící i rozestavěný), molo a obydlí odmítnuto; zaniklý most nevadí', () => {
    const p = along(straight, 1)[4]!;
    const span = bridgeSpanAt(straight, p.x, p.z, 0)!;
    expect(checkBridgePlacement(straight, EMPTY, span).ok).toBe(true);
    const other = bridgeSpanAt(straight, p.x, p.z, BRIDGE_TURN_MAX_DEG)!;
    const standing = { ...EMPTY, bridges: [{ ends: other.ends }] };
    expect(checkBridgePlacement(straight, standing, span).reason).toBe(OVERLAPS_BRIDGE);
    const gone = { ...EMPTY, bridges: [{ ends: other.ends, goneDay: 100 }] };
    expect(checkBridgePlacement(straight, gone, span).ok).toBe(true);
    const building = {
      ...EMPTY,
      constructions: [{ dwellingType: null, position: null, bridge: { ends: other.ends } }],
    };
    expect(checkBridgePlacement(straight, building, span).reason).toBe(OVERLAPS_BRIDGE);
    // molo u konce mostu, natočené k vodě podél osy mostu
    const [a, b] = span.ends;
    const pier = { x: a[0], z: a[1], rotation: Math.atan2(b[0] - a[0], b[1] - a[1]) };
    const withPier = { ...EMPTY, piers: [{ position: pier }] };
    expect(checkBridgePlacement(straight, withPier, span).reason).toBe('Překrývá se s molem.');
    const withHut = {
      ...EMPTY,
      dwellings: [{ type: 'zemnice' as const, position: { x: a[0], z: a[1], rotation: 0 } }],
    };
    expect(checkBridgePlacement(straight, withHut, span).reason).toBe(OVERLAPS_DWELLING);
  });

  it('molo nepřes most', () => {
    const p = along(straight, 1)[4]!;
    const span = bridgeSpanAt(straight, p.x, p.z, 0)!;
    const [a, b] = span.ends;
    const len = length2(b[0] - a[0], b[1] - a[1]);
    // pevný konec mola 3 m za koncem mostu na břehu, natočený k vodě podél osy mostu
    const position = {
      x: a[0] - ((b[0] - a[0]) / len) * 3,
      z: a[1] - ((b[1] - a[1]) / len) * 3,
      rotation: 0,
    };
    expect(checkPierPlacement(straight, EMPTY, position).ok).toBe(true);
    const village = { ...EMPTY, bridges: [{ ends: span.ends }] };
    expect(checkPierPlacement(straight, village, position).reason).toBe(OVERLAPS_BRIDGE);
  });

  it('půdorys mostu: pás 4 m od konce ke konci', () => {
    const corners = bridgeFootprint([
      [0, 0],
      [10, 0],
    ]);
    expect(corners).toEqual([
      [0, 2],
      [10, 2],
      [10, -2],
      [0, -2],
    ]);
  });
});
