import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  generateLandscapeAttempt,
  length2,
  riversOf,
  type Landscape,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
  type StreamPoint,
} from '../../../landscape';
import { PREMIUM_LAYER_VERSION } from '../../../landscape/premium/generate';
import { BOATS } from '../../rules/rules-boats';
import {
  boatRoute,
  boatRouteS,
  riverNetwork,
  riverSpotNear,
  type RiverNetwork,
  type RiverSpot,
} from '../river-route';

// Cesta člunu po řece (plán Monoxyly a molo, Úloha 2): síť z os řek kostry a řeky prémie, směr
// toku podle pořadí bodů osy, soutok a ramena jako uzly.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const PREMIUM2: LayerVersions = { ...SKELETON, premium: PREMIUM_LAYER_VERSION };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
const slice = (...rivers: SkeletonRiverPort[]): SkeletonSlice => ({ world: 1, rivers, trails: [] });
/** Výřezy jako v testu pásma map s řekou (`skeleton/__tests__/skeleton-band.ts`). */
const SOUTOK = slice(port('N', 50, 40, 'in'), port('E', 64, 25, 'in'), port('S', 80, 45, 'out'));
const ROVNE = slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out'));

const confluence = generateLandscape(1, SKELETON, undefined, SOUTOK);
const straight = generateLandscape(1, SKELETON, undefined, ROVNE);
/** Prémiová řeka verze 1 (`Landscape.river`, bez výřezu kostry). */
const premium = generateLandscape(42, CURRENT_LAYER_VERSIONS, 'confluence');
const plain = generateLandscape(42);

function world(l: Landscape, p: StreamPoint): { x: number; z: number } {
  const half = (l.size * l.cellSizeM) / 2;
  return { x: -half + (p.x + 0.5) * l.cellSizeM, z: -half + (p.y + 0.5) * l.cellSizeM };
}

/** Místo na ose řeky `k` v podílu `share` její délky (podle bodů). */
function spotAt(l: Landscape, net: RiverNetwork, k: number, share: number): RiverSpot {
  const course = riversOf(l)[k]!;
  const p = world(l, course[Math.floor(share * (course.length - 1))]!);
  const spot = riverSpotNear(net, p.x, p.z, 1);
  expect(spot).not.toBeNull();
  expect(spot!.river).toBe(k);
  return spot!;
}

function passesNear(spots: readonly RiverSpot[], x: number, z: number, m: number): boolean {
  return spots.some((s) => length2(s.x - x, s.z - z) <= m);
}

describe('síť řek mapy', () => {
  it('hladina os řek po indexu nestoupá – osa vede od pramene k ústí', () => {
    for (const l of [confluence, straight, premium]) {
      const rivers = riversOf(l);
      expect(rivers.length).toBeGreaterThan(0);
      for (const course of rivers) {
        for (let i = 1; i < course.length; i++) {
          expect(course[i]!.level).toBeLessThanOrEqual(course[i - 1]!.level);
        }
      }
    }
  });

  it('krajina bez řeky síť nemá; síť je z řek, ne z potoka, a jen jednou na krajinu', () => {
    expect(plain.river).toBeUndefined();
    expect(plain.rivers ?? []).toHaveLength(0);
    expect(riverNetwork(plain)).toBeNull();
    const net = riverNetwork(confluence)!;
    expect(riverNetwork(confluence)).toBe(net);
    expect(net.axes).toHaveLength(riversOf(confluence).length);
    expect(riverNetwork(premium)!.axes).toHaveLength(1);
    // potok daleko od řek do sítě nepatří
    const rivers = riversOf(confluence).flatMap((course) =>
      course.map((p) => world(confluence, p)),
    );
    const brook = confluence.stream
      .map((p) => world(confluence, p))
      .find((p) => rivers.every((r) => length2(r.x - p.x, r.z - p.z) > 150));
    expect(brook).toBeDefined();
    expect(riverSpotNear(net, brook!.x, brook!.z, 30)).toBeNull();
  });

  it('místo u řeky: ve vodě dosah 0, na břehu vzdálenost od okraje vody, dál než maxM nic', () => {
    const net = riverNetwork(straight)!;
    const mid = spotAt(straight, net, 0, 0.5);
    expect(mid.bankM).toBe(0);
    expect([mid.bankX, mid.bankZ]).toEqual([mid.x, mid.z]);
    // kolmo od osy na obě strany
    const axis = net.axes[0]!;
    const a = axis[mid.segment]!;
    const b = axis[mid.segment + 1]!;
    const len = length2(b.x - a.x, b.z - a.z);
    const nx = -(b.z - a.z) / len;
    const nz = (b.x - a.x) / len;
    for (const side of [1, -1]) {
      const half = side > 0 ? a.halfLeft : a.halfRight;
      const qx = mid.x + side * nx * (half + 30);
      const qz = mid.z + side * nz * (half + 30);
      const near = riverSpotNear(net, qx, qz, 60)!;
      expect(near.river).toBe(0);
      expect(near.bankM).toBeGreaterThan(20);
      expect(near.bankM).toBeLessThan(40);
      // místo přistání leží na okraji vody, mezi osou a dotazem
      expect(length2(near.bankX - near.x, near.bankZ - near.z)).toBeLessThan(
        length2(qx - near.x, qz - near.z),
      );
      expect(riverSpotNear(net, qx, qz, near.bankM - 1)).toBeNull();
    }
  });

  it('místo přistání jen tam, kam se dojde – odmítnuté přistání vybere jiné místo', () => {
    const net = riverNetwork(straight)!;
    const mid = spotAt(straight, net, 0, 0.5);
    const near = riverSpotNear(net, mid.x + 60, mid.z, 200)!;
    const blocked = riverSpotNear(
      net,
      mid.x + 60,
      mid.z,
      200,
      (x, z) => length2(x - near.bankX, z - near.bankZ) > 30,
    )!;
    expect(length2(blocked.bankX - near.bankX, blocked.bankZ - near.bankZ)).toBeGreaterThan(30);
    expect(blocked.bankM).toBeGreaterThanOrEqual(near.bankM);
    expect(riverSpotNear(net, mid.x + 60, mid.z, 200, () => false)).toBeNull();
  });
});

describe('cesta člunu po síti', () => {
  it('po proudu rychleji než proti proudu; cesta zpět prohodí metry po a proti proudu', () => {
    for (const l of [straight, premium, confluence]) {
      const net = riverNetwork(l)!;
      const upper = spotAt(l, net, 0, 0.2);
      const lower = spotAt(l, net, 0, 0.8);
      const down = boatRoute(net, upper, lower)!;
      const up = boatRoute(net, lower, upper)!;
      expect(down.upM).toBe(0);
      expect(down.downM).toBeGreaterThan(500);
      expect(up.downM).toBe(0);
      expect(up.upM).toBeCloseTo(down.downM, 6);
      expect(boatRouteS(down)).toBeCloseTo(down.downM / BOATS.downMps, 6);
      expect(boatRouteS(down)).toBeLessThan(boatRouteS(up));
      // trasa jde od místa k místu
      expect(down.spots[0]).toEqual(upper);
      expect(down.spots.at(-1)).toEqual(lower);
    }
  });

  it('stejné místo nic nestojí; na jednom úseku jede rovnou', () => {
    const net = riverNetwork(straight)!;
    const spot = spotAt(straight, net, 0, 0.5);
    expect(boatRoute(net, spot, spot)).toMatchObject({ downM: 0, upM: 0 });
    const axis = net.axes[0]!;
    const a = axis[spot.segment]!;
    const b = axis[spot.segment + 1]!;
    const at = (t: number): RiverSpot =>
      riverSpotNear(net, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 1)!;
    const p = at(0.25);
    const q = at(0.75);
    expect(p.segment).toBe(q.segment);
    const route = boatRoute(net, p, q)!;
    expect(route.upM).toBe(0);
    expect(route.downM).toBeCloseTo(0.5 * length2(b.x - a.x, b.z - a.z), 6);
    expect(route.spots).toEqual([p, q]);
  });

  it('z přítoku na hlavní tok a z hlavního toku na přítok vede přes soutok', () => {
    const net = riverNetwork(confluence)!;
    const courses = riversOf(confluence);
    const mouth = world(confluence, courses[1]!.at(-1)!);
    const tributary = spotAt(confluence, net, 1, 0.5);
    const below = spotAt(confluence, net, 0, 0.9);
    const above = spotAt(confluence, net, 0, 0.1);
    // přítok → hlavní tok pod soutokem: celou cestu po proudu
    const down = boatRoute(net, tributary, below)!;
    expect(down.upM).toBe(0);
    expect(passesNear(down.spots, mouth.x, mouth.z, 40)).toBe(true);
    // přítok → hlavní tok nad soutokem: k soutoku po proudu, pak proti proudu hlavního toku
    const across = boatRoute(net, tributary, above)!;
    expect(across.downM).toBeGreaterThan(0);
    expect(across.upM).toBeGreaterThan(0);
    expect(passesNear(across.spots, mouth.x, mouth.z, 40)).toBe(true);
    // zpět z hlavního toku na přítok: metry po a proti proudu se prohodí
    const back = boatRoute(net, above, tributary)!;
    expect(back.downM).toBeCloseTo(across.upM, 6);
    expect(back.upM).toBeCloseTo(across.downM, 6);
    expect(boatRoute(net, below, tributary)!.downM).toBe(0);
  });

  it('dvě řeky bez spojení na jedné mapě se nespojí (prémiová řeka a řeky kostry zvlášť)', () => {
    // dvě nespojené sítě: osa řeky prémie a hlavní tok kostry v jedné krajině
    const twin: Landscape = {
      ...straight,
      rivers: straight.rivers!.slice(0, 1),
      riverArms: [],
      river: premium.river!,
    };
    const net = riverNetwork(twin)!;
    expect(net.axes).toHaveLength(2);
    expect(net.links).toHaveLength(0);
    const skeletonRiver = net.axes[0]!;
    const premiumRiver = net.axes[1]!;
    const s = skeletonRiver[Math.floor(skeletonRiver.length / 2)]!;
    const p = premiumRiver[Math.floor(premiumRiver.length / 2)]!;
    const a = riverSpotNear(net, s.x, s.z, 0)!;
    const b = riverSpotNear(net, p.x, p.z, 0)!;
    expect([a.river, b.river]).toEqual([0, 1]);
    expect(boatRoute(net, a, b)).toBeNull();
  });

  it('výsledek nezávisí na pořadí dotazů ani na mezipaměti', () => {
    const queries = (l: Landscape): [RiverSpot, RiverSpot][] => {
      const net = riverNetwork(l)!;
      return [
        [spotAt(l, net, 1, 0.3), spotAt(l, net, 0, 0.2)],
        [spotAt(l, net, 0, 0.7), spotAt(l, net, 1, 0.6)],
        [spotAt(l, net, 0, 0.1), spotAt(l, net, 0, 0.95)],
      ];
    };
    const first = queries(confluence).map(([a, b]) => boatRoute(riverNetwork(confluence)!, a, b));
    const fresh = generateLandscape(1, SKELETON, undefined, SOUTOK);
    const reversed = queries(fresh)
      .reverse()
      .map(([a, b]) => boatRoute(riverNetwork(fresh)!, a, b))
      .reverse();
    expect(reversed).toEqual(first);
  });
});

describe('ramena říční nivy (prémie na kostře)', () => {
  // přijatý pokus prémie 2 na výřezu „brod“ (seed 1 → pokus 2): slepé rameno i rameno kolem ostrova
  const floodplain = generateLandscapeAttempt(2, PREMIUM2, 'river-floodplain', {
    world: 1,
    rivers: [port('N', 60, 35, 'in'), port('S', 70, 35, 'out')],
    trails: [
      { side: 'W', at: 40 },
      { side: 'E', at: 90 },
    ],
  });
  const arms = floodplain.riverArms ?? [];
  const oxbow = arms.find((a) => a.kind === 'oxbow')!;
  const island = arms.find((a) => a.kind === 'island')!;

  it('slepé rameno se k řece připojí jen dolním koncem, rameno kolem ostrova oběma', () => {
    expect(oxbow).toBeDefined();
    expect(island).toBeDefined();
    const net = riverNetwork(floodplain)!;
    const ends = (k: number): [number, number][] =>
      net.links
        .filter((link) => link.fromRiver === k || link.toRiver === k)
        .map((link) => [link.fromRiver, link.toRiver]);
    expect(ends(oxbow.river)).toEqual([[oxbow.river, 0]]);
    expect(ends(island.river).sort()).toEqual([
      [0, island.river],
      [island.river, 0],
    ]);
  });

  it('ze slepého ramene se jede ven jeho ústím, i když je horní konec u řeky blíž', () => {
    const net = riverNetwork(floodplain)!;
    const course = riversOf(floodplain)[oxbow.river]!;
    const head = world(floodplain, course[0]!);
    const mouth = world(floodplain, course.at(-1)!);
    const inArm = riverSpotNear(net, head.x, head.z, 0)!;
    expect(inArm.river).toBe(oxbow.river);
    // bod hlavního toku nejblíž hornímu konci ramene
    const nearest = net.axes[0]!.reduce((best, v) =>
      length2(v.x - head.x, v.z - head.z) < length2(best.x - head.x, best.z - head.z) ? v : best,
    );
    const main = riverSpotNear(net, nearest.x, nearest.z, 0)!;
    expect(main.river).toBe(0);
    const direct = length2(head.x - main.x, head.z - main.z);
    expect(direct).toBeLessThan(150);
    const route = boatRoute(net, inArm, main)!;
    expect(route).not.toBeNull();
    expect(passesNear(route.spots, mouth.x, mouth.z, 30)).toBe(true);
    expect(route.downM + route.upM).toBeGreaterThan(2 * direct);
  });
});
