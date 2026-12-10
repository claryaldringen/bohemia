import { describe, expect, it } from 'vitest';
import { TICK_MS, type Pos } from '@bohemia/game';
import { churchDoor, defaultChurchDims } from '@bohemia/game';
import { CHILD_FIGURE_SCALE } from '../refugee-march';
import { DOOR_FRONT_MEN, churchLadders, withChurchShapes } from '../church-attack';
import {
  JourneyGlide,
  PLAY_LAG_TICKS,
  headingOf,
  journeyFigures,
  journeyFormation,
  journeyHerdFigures,
  journeyHorseIds,
  pickRider,
  ridersAt,
  selectedRider,
  withCutAxes,
  CUT_FRONT_MEN,
  LIGHT_FRONT_MEN,
  PLUNDER_RUNNERS,
  plunderRun,
  shootFireArrows,
  type SceneJourney,
} from '../journey-riders';

// Jezdci výjezdu ve scéně vsi (lord-control.md – Ve scéně; journey.md – Scéna vsi).

const man = (
  key: string,
  mounted: boolean,
  lord = false,
  wounded = false,
  extra: Partial<SceneJourney['men'][number]> = {},
): SceneJourney['men'][number] => ({
  key,
  personId: Number(key),
  lord,
  mounted,
  wounded,
  look: 'line',
  led: false,
  ...extra,
});

function journey(over: Partial<SceneJourney> = {}): SceneJourney {
  return {
    journeyId: 'j1',
    own: true,
    leader: 'Bořivoj',
    house: 'Kněžičtí',
    tick: 100,
    pos: { x: 10, z: 20 },
    goal: null,
    men: [man('1', true, true), man('2', true), man('3', false), man('4', false, false, true)],
    arrived: false,
    phase: 'out',
    waitDaysLeft: null,
    home: null,
    ...over,
  };
}

describe('journeyFormation – rozestavení kolem středu skupiny', () => {
  it('vojvoda na koni uprostřed, jezdci vpředu, pěší za nimi a raněný vzadu', () => {
    const poses = journeyFormation(journey(), { x: 0, z: 1 });
    expect(poses.map((p) => p.key)).toEqual(['1', '2', '3', '4']);
    const at = new Map(poses.map((p) => [p.key, p]));
    expect(at.get('1')).toMatchObject({ x: 10, z: 20, mounted: true, lord: true });
    // směr na sever (+z): pěší mají menší z než jezdci
    const riderZ = Math.min(at.get('1')!.z, at.get('2')!.z);
    expect(at.get('3')!.z).toBeLessThan(riderZ);
    expect(at.get('4')!.z).toBeLessThan(riderZ);
    // nikdo nestojí na sobě
    for (const a of poses) {
      for (const b of poses) {
        if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.9);
      }
    }
    expect(poses.every((p) => p.speed === 0 && p.hz === 1)).toBe(true);
  });

  it('otočený směr otočí celý hlouček kolem středu', () => {
    const north = journeyFormation(journey(), { x: 0, z: 1 });
    const east = journeyFormation(journey(), { x: 1, z: 0 });
    north.forEach((n, i) => {
      const e = east[i]!;
      // vzdálenost od středu se nemění
      expect(Math.hypot(e.x - 10, e.z - 20)).toBeCloseTo(Math.hypot(n.x - 10, n.z - 20), 6);
    });
    // pěší jsou na východ směrem za jezdci – menší x
    expect(east[2]!.x).toBeLessThan(10);
  });
});

describe('sekání pilíře mostu (bridges.md – Zničení ve válce)', () => {
  const PIER = { x: 100, z: 50 };
  const EAST = { x: 1, z: 0 };
  const six = ['1', '2', '3', '4', '5'].map((k) => man(k, k === '1', k === '1'));
  const cutting = journey({
    pos: PIER,
    arrived: true,
    men: [...six, man('6', false, false, true)],
    cutting: { pos: PIER, axis: EAST },
  });

  it('první řada seká na břehu čelem přes vodu, ostatní čekají za ní, raněný neseká', () => {
    const poses = journeyFormation(cutting, { x: 0, z: 1 });
    const working = poses.filter((p) => p.work === 'fell');
    expect(working).toHaveLength(CUT_FRONT_MEN);
    expect(working.map((p) => p.key)).toEqual(['1', '2', '3', '4']);
    for (const p of poses) {
      // hledí ve směru mostu, stojí za koncem mostu (na břehu)
      expect([p.hx, p.hz]).toEqual([1, 0]);
      expect(p.x).toBeLessThan(PIER.x);
      expect(Math.hypot(p.x - PIER.x, p.z - PIER.z)).toBeLessThan(5);
    }
    expect(poses.find((p) => p.key === '6')?.work).toBeUndefined();
    // vojvoda sesedl – kůň stojí vedle něj
    const lord = poses.find((p) => p.key === '1')!;
    expect(lord.mounted).toBe(false);
    expect(lord.led).toBe(true);
  });

  it('sekáč má klip sekery, cestou k pilíři chůzi se sekerou', () => {
    const poses = journeyFormation(cutting, EAST);
    const { figures } = journeyFigures(poses);
    expect(figures.filter((f) => f.clip === 'fell')).toHaveLength(CUT_FRONT_MEN);
    const walking = journeyFigures([{ ...poses[0]!, speed: 1.2 }]).figures[0]!;
    expect(walking.clip).toBe('walk-axe');
  });

  it('směr mostu z mostu vsi scény, jehož konec je místo sekání; neznámý most beze směru', () => {
    const bridges = [
      {
        id: 7,
        kind: 'wood' as const,
        ends: [
          [100, 50],
          [100, 80],
        ] as [[number, number], [number, number]],
        built: true,
        progress: 1,
      },
    ];
    const plain = journey();
    const [a, b] = withCutAxes([plain, journey({ cutting: { pos: PIER } })], bridges);
    expect(a).toBe(plain);
    expect(b!.cutting).toEqual({ pos: PIER, axis: { x: 0, z: 1 } });
    const far = journey({ cutting: { pos: { x: 0, z: 0 } } });
    expect(withCutAxes([far], bridges)[0]!.cutting).toEqual({ pos: { x: 0, z: 0 } });
    // bez směru hledí sekáči, kudy hlouček přišel
    const poses = journeyFormation(far, EAST);
    expect(poses.every((p) => p.hx === 1 && p.hz === 0)).toBe(true);
  });
});

describe('ridersAt – každý muž jde plynule, ne jen střed skupiny', () => {
  it('muž jde ze své nakreslené polohy na nové místo v hloučku a hledí, kam jde', () => {
    const from = journeyFormation(journey(), { x: 0, z: 1 });
    // skupina se otočí na východ a posune o 3 m – místa mužů se změní různě
    const to = journeyFormation(journey({ pos: { x: 13, z: 20 } }), { x: 1, z: 0 });
    const half = ridersAt(from, to, 0.5, 2);
    half.forEach((p, i) => {
      expect(p.x).toBeCloseTo((from[i]!.x + to[i]!.x) / 2, 6);
      expect(p.z).toBeCloseTo((from[i]!.z + to[i]!.z) / 2, 6);
      const d = Math.hypot(to[i]!.x - from[i]!.x, to[i]!.z - from[i]!.z);
      expect(p.speed).toBeCloseTo(d / 2, 6);
      expect(p.hx).toBeCloseTo((to[i]!.x - from[i]!.x) / d, 6);
    });
    // pěší vzadu jde jinou cestou než vojvoda – posun mužů není posun středu
    const lordMove = Math.hypot(half[0]!.x - from[0]!.x, half[0]!.z - from[0]!.z);
    const footMove = Math.hypot(half[3]!.x - from[3]!.x, half[3]!.z - from[3]!.z);
    expect(Math.abs(lordMove - footMove)).toBeGreaterThan(0.5);
    // na konci stojí na novém místě
    expect(ridersAt(from, to, 1, 2)).toEqual(to);
  });

  it('nový muž a skok přes mapu stojí rovnou v novém stavu', () => {
    const from = journeyFormation(journey({ men: [man('1', true, true)] }), { x: 0, z: 1 });
    const to = journeyFormation(journey({ pos: { x: 900, z: 20 } }), { x: 1, z: 0 });
    expect(ridersAt(from, to, 0.5, 2)).toEqual(to);
  });
});

describe('JourneyGlide – plynule mezi stavy ze serveru', () => {
  it('hlouček, který stál, se rozjede se zásobou PLAY_LAG_TICKS a jde tempem jádra', () => {
    const glide = new JourneyGlide();
    expect(glide.set([journey()], 0, false)).toBe(true);
    const start = glide.at(0, false).poses;
    // 4 takty po 250 ms; dotaz přišel po 1 s – rozjede se o 4 takty později (zásoba 8 taktů)
    expect(glide.set([journey({ tick: 104, pos: { x: 10, z: 23 } })], 1000, false)).toBe(true);
    expect(PLAY_LAG_TICKS).toBe(8);
    expect(glide.at(1000 + 4 * TICK_MS, false).poses[0]!.z).toBeCloseTo(start[0]!.z, 6);
    const mid = glide.at(1000 + 6 * TICK_MS, false);
    expect(mid.moving).toBe(true);
    expect(mid.poses[0]!.z).toBeCloseTo(start[0]!.z + 1.5, 6);
    const end = glide.at(1000 + 8 * TICK_MS, false);
    expect(end.poses[0]!.z).toBeCloseTo(23, 6);
    expect(end.moving).toBe(false);
  });

  it('stejný takt pohyb nepřeruší a omezený pohyb stojí rovnou na novém místě', () => {
    const glide = new JourneyGlide();
    glide.set([journey()], 0, false);
    glide.set([journey({ tick: 104, pos: { x: 10, z: 24 } })], 1000, false);
    expect(glide.set([journey({ tick: 104, pos: { x: 10, z: 24 } })], 1200, false)).toBe(false);
    expect(glide.at(1000 + 6 * TICK_MS, false).poses[0]!.z).toBeCloseTo(22, 6);
    const frozen = new JourneyGlide();
    frozen.set([journey()], 0, true);
    frozen.set([journey({ tick: 104, pos: { x: 10, z: 24 } })], 1000, true);
    expect(frozen.at(1100, true).poses[0]!.z).toBeCloseTo(24, 6);
  });

  it('stavy chodí nepravidelně – muž jde stálým tempem (± 10 %) a nestojí (D49)', () => {
    // jezdec 5,25 m/s rovně; worker ukládá po 1–1,5 s, prohlížeč se ptá po 500 ms – dřív muž
    // střídavě stál a dobíhal (0–10,5 m/s)
    const speed = 5.25;
    const state = (tick: number): SceneJourney =>
      journey({ tick, pos: { x: 10, z: 20 + ((tick - 100) * speed * TICK_MS) / 1000 } });
    const arrivals: [number, number][] = [
      [1000, 104],
      [2000, 108],
      [3500, 113],
      [4500, 117],
      [5500, 121],
      [7000, 127],
      [8000, 130],
      [9000, 134],
      [10000, 138],
    ];
    const glide = new JourneyGlide();
    glide.set([state(100)], 0, false);
    let k = 0;
    let prev: Pos | null = null;
    const speeds: number[] = [];
    for (let t = 0; t <= 10_000; t += 100) {
      while (k < arrivals.length && arrivals[k]![0] <= t) {
        glide.set([state(arrivals[k]![1])], arrivals[k]![0], false);
        k++;
      }
      const p = glide.at(t, false).poses[0]!;
      if (prev && t > 2100) speeds.push(Math.hypot(p.x - prev.x, p.z - prev.z) / 0.1);
      prev = p;
    }
    expect(speeds.length).toBeGreaterThan(70);
    for (const v of speeds) expect(Math.abs(v - speed) / speed).toBeLessThanOrEqual(0.1);
  });

  it('dlouho stojící hlouček na rozkaz vyrazí do PLAY_LAG_TICKS po vyražení tempem jádra (Martin 18. 11. 2026)', () => {
    // „když ho někam pošlu, tak zezačátku jde hrozně pomalu“: stojící hlouček worker ukládá po
    // 40 taktech (CHECKPOINT_TICKS), rozkaz přišel 20 taktů po posledním stojícím bodu (vyrazil
    // v taktu 23), pak worker ukládá každé kolo (4 takty); události chodí 100 ms po taktu kola.
    // Dřív scéna hrála stojící body se zpožděním 40 taktů a první krok roztáhla od posledního
    // stojícího bodu – vojvoda 8 s stál, pak šel 0,7 m/s.
    const speed = 3.5;
    const stand = { x: 10, z: 20 };
    const setOut = 22;
    const lone = [man('1', false, true)];
    const standing = (tick: number): SceneJourney =>
      journey({ tick, pos: stand, arrived: true, men: lone });
    const moving = (tick: number): SceneJourney =>
      journey({
        tick,
        pos: { x: 10, z: 20 + ((tick - setOut) * speed * TICK_MS) / 1000 },
        setOut: { tick: setOut, pos: stand },
        men: lone,
      });
    const arrivals: [number, SceneJourney][] = [
      ...[-80, -40, 0].map((t): [number, SceneJourney] => [t * TICK_MS + 100, standing(t)]),
      ...[26, 30, 34, 38, 42, 46, 50, 54, 58, 62, 66, 70].map((t): [number, SceneJourney] => [
        t * TICK_MS + 100,
        moving(t),
      ]),
    ];
    const glide = new JourneyGlide();
    let k = 0;
    let prev: Pos | null = null;
    let firstMove: number | null = null;
    const speeds: number[] = [];
    for (let t = -80 * TICK_MS + 100; t <= 70 * TICK_MS; t += 100) {
      while (k < arrivals.length && arrivals[k]![0] <= t) {
        glide.set([arrivals[k]![1]], arrivals[k]![0], false);
        k++;
      }
      const p = glide.at(t, false).poses[0]!;
      if (prev && Math.hypot(p.x - prev.x, p.z - prev.z) > 1e-6) {
        firstMove ??= t;
        if (t - firstMove >= 200 && t - firstMove <= 4000) {
          speeds.push(Math.hypot(p.x - prev.x, p.z - prev.z) / 0.1);
        }
      }
      prev = p;
    }
    // vyrazí nejpozději PLAY_LAG_TICKS po vyražení (+ jedno kolo dotazu) – ne až za 10 s
    expect(firstMove).not.toBeNull();
    expect(firstMove!).toBeLessThanOrEqual((setOut + PLAY_LAG_TICKS) * TICK_MS + 200);
    // a od prvního kroku jde tempem jádra (± 10 %)
    expect(speeds.length).toBeGreaterThan(30);
    for (const v of speeds) expect(Math.abs(v - speed) / speed).toBeLessThanOrEqual(0.1);
  });

  it('stojící hlouček dostává stojící body – přehrávání zůstane nejvýš PLAY_LAG_TICKS za nimi', () => {
    const glide = new JourneyGlide();
    const at = { x: 10, z: 20 };
    glide.set([journey({ tick: 0, pos: at, arrived: true })], 0, false);
    glide.set([journey({ tick: 40, pos: at, arrived: true })], 40 * TICK_MS, false);
    glide.set([journey({ tick: 80, pos: at, arrived: true })], 80 * TICK_MS, false);
    // první krok bez údaje o vyražení (návštěvník): pohyb od posledního stojícího bodu, ne od taktu 40
    glide.set([journey({ tick: 84, pos: { x: 10, z: 24 } })], 84 * TICK_MS, false);
    const lead = glide.at(84 * TICK_MS + (PLAY_LAG_TICKS - 4) * TICK_MS + 10, false);
    expect(lead.poses[0]!.z).toBeGreaterThan(20);
  });

  it('dojetí → rozkaz za 5–10 s: vyrazí ≈ PLAY_LAG_TICKS po vyražení tempem jádra (kontrola D94)', () => {
    // hlouček jde, v taktu 40 dojede; stojící bod worker uloží až za 40 taktů, rozkaz přijde dřív –
    // dřív scéna přehrávala od dojetí (stav dojetí má `moved`) a rozjela se až 4–9,6 s po serveru
    const speed = 3.5;
    const lone = [man('1', false, true)];
    const step = (speed * TICK_MS) / 1000;
    for (const wait of [20, 30, 40]) {
      const setOut = 40 + wait;
      const walking = (tick: number): SceneJourney =>
        journey({ tick, pos: { x: 10, z: 20 + tick * step }, men: lone });
      const moving = (tick: number): SceneJourney =>
        journey({
          tick,
          pos: { x: 10, z: 20 + 40 * step + (tick - setOut) * step },
          setOut: { tick: setOut, pos: { x: 10, z: 20 + 40 * step } },
          men: lone,
        });
      const arrivals: [number, SceneJourney][] = [
        ...[0, 4, 8, 12, 16, 20, 24, 28, 32, 36].map((t): [number, SceneJourney] => [
          t * TICK_MS + 100,
          walking(t),
        ]),
        [40 * TICK_MS + 100, journey({ ...walking(40), arrived: true })],
        ...[4, 8, 12, 16, 20, 24, 28].map((d): [number, SceneJourney] => [
          (setOut + d) * TICK_MS + 100,
          moving(setOut + d),
        ]),
      ];
      const glide = new JourneyGlide();
      let k = 0;
      let prev: Pos | null = null;
      let restart: number | null = null;
      const speeds: number[] = [];
      for (let t = 100; t <= (setOut + 28) * TICK_MS; t += 100) {
        while (k < arrivals.length && arrivals[k]![0] <= t) {
          glide.set([arrivals[k]![1]], arrivals[k]![0], false);
          k++;
        }
        const p = glide.at(t, false).poses[0]!;
        const moved = prev !== null && Math.hypot(p.x - prev.x, p.z - prev.z) > 1e-6;
        if (moved && t > setOut * TICK_MS) {
          restart ??= t;
          if (t - restart >= 200) speeds.push(Math.hypot(p.x - prev!.x, p.z - prev!.z) / 0.1);
        }
        prev = p;
      }
      expect(restart).not.toBeNull();
      expect(restart!).toBeLessThanOrEqual((setOut + PLAY_LAG_TICKS) * TICK_MS + 300);
      expect(speeds.length).toBeGreaterThan(20);
      for (const v of speeds) expect(Math.abs(v - speed) / speed).toBeLessThanOrEqual(0.1);
    }
  });

  it('zmizelý výjezd scéna nekreslí', () => {
    const glide = new JourneyGlide();
    glide.set([journey()], 0, false);
    expect(glide.set([], 10, false)).toBe(true);
    expect(glide.active()).toBe(false);
    expect(glide.at(20, false).poses).toEqual([]);
  });
});

describe('headingOf, journeyFigures a pickRider', () => {
  it('směr z posunu, jinak k cíli, jinak jako dřív', () => {
    expect(headingOf(journey(), journey({ pos: { x: 14, z: 20 } }), null)).toEqual({ x: 1, z: 0 });
    expect(headingOf(null, journey({ goal: { x: 10, z: 10 } }), null)).toEqual({ x: 0, z: -1 });
    expect(headingOf(journey(), journey(), { x: -1, z: 0 })).toEqual({ x: -1, z: 0 });
  });

  it('jezdec sedí na koni, pěší jde jako vesničan, stojící jezdec na stojícím koni', () => {
    const poses = journeyFormation(journey(), { x: 0, z: 1 });
    const moving = poses.map((p) => ({ ...p, speed: 1.5 }));
    const out = journeyFigures(moving);
    expect(out.animals).toHaveLength(2);
    expect(out.figures.map((f) => f.clip)).toEqual(['ride', 'ride', 'walk', 'walk']);
    expect(out.figures[0]!.lift).toBeGreaterThan(1);
    const still = journeyFigures(poses);
    expect(still.figures.map((f) => f.clip)).toEqual(['ride-idle', 'ride-idle', 'idle', 'idle']);
    expect(still.animals.every((a) => a.speed === 0)).toBe(true);
  });

  it('pěší žena je vesničanka (woman.glb, folk), dítě má měřítko dítěte', () => {
    const j = journey({
      men: [
        man('1', false, false, false, { look: 'woman' }),
        man('2', false, false, false, { look: 'child' }),
        man('3', false, false, false, { look: 'man' }),
      ],
    });
    const out = journeyFigures(journeyFormation(j, { x: 0, z: 1 }));
    const by = new Map(out.figures.map((f) => [f.key, f]));
    expect(by.get('j' + 'j1:1')).toMatchObject({ kind: 'woman', side: 'folk' });
    expect(by.get('jj1:2')!.scale).toBe(CHILD_FIGURE_SCALE);
    expect(by.get('jj1:3')).toMatchObject({ kind: 'man', side: 'folk' });
    expect(by.get('jj1:3')!.scale).toBeUndefined();
    expect(out.animals).toHaveLength(0);
  });

  it('jezdec s vedeným koněm jde pěšky a kůň stranou vedle něj, stejným směrem a krokem', () => {
    const j = journey({ men: [man('1', false, true, false, { led: true })] });
    const [pose] = journeyFormation(j, { x: 0, z: 1 });
    const out = journeyFigures([{ ...pose!, speed: 1.2 }]);
    expect(out.figures).toHaveLength(1);
    expect(out.figures[0]!.lift).toBe(0);
    expect(out.figures[0]!.clip).toBe('walk');
    expect(out.animals).toHaveLength(1);
    const horse = out.animals[0]!;
    expect(horse).toMatchObject({ species: 'horse', hx: 0, hz: 1, speed: 1.2 });
    expect(Math.hypot(horse.x - pose!.x, horse.z - pose!.z)).toBeCloseTo(1.2, 5);
  });

  it('journeyHorseIds zahrne koně jezdce i vedeného koně', () => {
    const village = {
      pens: [
        {
          horses: [
            { id: 10, riderId: 1 },
            { id: 11, riderId: 2 },
            { id: 12, riderId: 3 },
          ],
        },
      ],
    } as unknown as Parameters<typeof journeyHorseIds>[0];
    const j = journey({
      men: [man('1', true, true), man('2', false, false, false, { led: true }), man('3', false)],
    });
    expect([...journeyHorseIds(village, [j])].sort()).toEqual([10, 11]);
  });

  it('klik na jezdce ho najde podle průmětu od země po hlavu', () => {
    const poses = journeyFormation(journey(), { x: 0, z: 1 });
    // pohled shora: x → px, z → py, výška posune nahoru o 10 px/m
    const project = (x: number, y: number, z: number) => ({ x: x * 10, y: z * 10 - y * 10 });
    const hit = pickRider(poses, 100, 200 - 15, project, () => 0);
    expect(hit?.pose.key).toBe('1');
    expect(pickRider(poses, 0, 0, project, () => 0)).toBeNull();
  });
});

// Martin 14. 11. 2026: „Někam jsem poslal vojvodu, ale zmizelo kolem něj označení.“ – vojvoda na
// výjezdu už není postava vsi, výběr (osoba vsi) jde s jeho jezdcem jako jednotka v 0 A.D.
describe('selectedRider – výběr jede s jezdcem', () => {
  it('vybraná osoba vsi je jezdec vlastního výjezdu, jak je nakreslený – i když se hýbe', () => {
    const glide = new JourneyGlide();
    glide.set([journey()], 0, false);
    // 20 taktů (5 s) po 5 s – muži jdou 5 s, v půli cesty
    glide.set([journey({ tick: 120, pos: { x: 30, z: 20 } })], 20 * TICK_MS, false);
    const poses = glide.at(30 * TICK_MS, false).poses;
    const lord = selectedRider(poses, 1)!;
    expect(lord).toBe(poses.find((p) => p.key === '1'));
    expect(lord.speed).toBeGreaterThan(0);
    expect(lord.x).toBeGreaterThan(10);
    expect(lord.x).toBeLessThan(30);
  });

  it('nikdo vybraný, muž mimo výjezd a cizí jezdec – nic', () => {
    const poses = journeyFormation(journey(), { x: 0, z: 1 });
    expect(selectedRider(poses, null)).toBeNull();
    expect(selectedRider(poses, 99)).toBeNull();
    const visitor = journeyFormation(journey({ own: false }), { x: 0, z: 1 });
    expect(selectedRider(visitor, 1)).toBeNull();
  });
});

describe('journeyHerdFigures – stádo a odvedení za hloučkem (plán 2026-12-06-groups – Úloha B4c)', () => {
  it('odvedení za hloučkem, dobytek za nimi; jdou s hloučkem, bez stáda nic', () => {
    const j = journey({ herd: { livestock: 4, led: 2 } });
    const poses = journeyFormation(j, { x: 0, z: 1 }).map((p) => ({ ...p, speed: 1.2 }));
    const out = journeyHerdFigures(poses, [j]);
    expect(out.figures.map((f) => f.kind)).toEqual(['woman', 'man']);
    expect(out.figures.every((f) => f.clip === 'walk' && f.side === 'folk')).toBe(true);
    expect(out.animals).toHaveLength(4);
    expect(out.animals.every((a) => a.species === 'cow' && a.speed === 1.2)).toBe(true);
    // hlouček jde na sever (+z): odvedení za ním, dobytek ještě dál
    const front = Math.min(...poses.map((p) => p.z));
    const ledZ = Math.max(...out.figures.map((f) => f.z));
    expect(ledZ).toBeLessThan(front);
    expect(Math.max(...out.animals.map((a) => a.z))).toBeLessThan(ledZ);
    const still = journeyHerdFigures(journeyFormation(j, { x: 0, z: 1 }), [j]);
    expect(still.figures.every((f) => f.clip === 'idle')).toBe(true);
    expect(still.animals.every((a) => a.speed === 0)).toBe(true);
    expect(journeyHerdFigures(poses, [journey()])).toEqual({ figures: [], animals: [] });
  });
});

describe('zapalování stavby (groups.md – 31–35)', () => {
  const HOUSE = { x: 200, z: 80 };
  const men = ['1', '2', '3', '4', '5', '6', '7'].map((k) => man(k, k === '1', k === '1'));
  const lighting = journey({ pos: HOUSE, arrived: true, men, lighting: HOUSE });

  it('první kruh po obvodu podpaluje čelem ke stavbě, další čekají dál', () => {
    const poses = journeyFormation(lighting, { x: 0, z: 1 });
    const working = poses.filter((p) => p.work === 'seed');
    expect(working).toHaveLength(LIGHT_FRONT_MEN);
    for (const p of working) {
      const d = Math.hypot(p.x - HOUSE.x, p.z - HOUSE.z);
      expect(d).toBeGreaterThan(3);
      expect(d).toBeLessThan(6);
      // hledí ke středu stavby
      expect(p.hx * (HOUSE.x - p.x) + p.hz * (HOUSE.z - p.z)).toBeGreaterThan(0);
    }
    expect(poses.find((p) => p.key === '7')?.work).toBeUndefined();
    const { figures } = journeyFigures(poses);
    expect(figures.filter((f) => f.clip === 'seed')).toHaveLength(LIGHT_FRONT_MEN);
  });
});

// Plenění domu ve scéně (plán 2026-12-09-house-plunder – Úloha 10; Martin 9. 12. 2026: chození dovnitř
// a ven je jen animace): hra dům vyplení naráz, scéna do vzplanutí ukazuje, jak pár mužů dojde ke
// dveřím a zpět s nákladem.
describe('plenění domu – muži ke dveřím a zpět', () => {
  const HOUSE = { x: 200, z: 80 };
  const DOOR = { x: 200, z: 72 };
  const men = ['1', '2', '3', '4', '5', '6'].map((k) => man(k, k === '1', k === '1', k === '6'));
  const j = journey({
    pos: { x: 200, z: 62 },
    arrived: true,
    men,
    plundering: { door: DOOR, house: HOUSE },
  });

  it('hlouček stojí čelem k domu; nosiči jsou pěší a nezranění, nejvýš PLUNDER_RUNNERS', () => {
    const base = journeyFormation(j, { x: 1, z: 0 });
    // čelem k domu (dům je na sever od hloučku)
    expect(base.every((p) => p.hz > 0.9)).toBe(true);
    const keys = new Set<string>();
    for (let t = 0; t < 40; t += 0.25) {
      for (const p of plunderRun(base, j, t)) {
        const was = base.find((b) => b.key === p.key)!;
        if (p.x !== was.x || p.z !== was.z) keys.add(p.key);
      }
    }
    expect([...keys].sort()).toEqual(['2', '3', '4'].slice(0, PLUNDER_RUNNERS));
  });

  it('nosič dojde ke dveřím, chvíli stojí a vrátí se s nákladem (klip carry); poloha jen z času', () => {
    const base = journeyFormation(j, { x: 1, z: 0 });
    const runner = (t: number): ReturnType<typeof plunderRun>[number] =>
      plunderRun(base, j, t).find((p) => p.key === '2')!;
    const dists = Array.from({ length: 200 }, (_, i) => {
      const p = runner(i * 0.1);
      return Math.hypot(p.x - DOOR.x, p.z - DOOR.z);
    });
    expect(Math.min(...dists)).toBeLessThan(0.01);
    // stejný čas – stejná poloha (deterministicky, bez stavu)
    expect(runner(3.3)).toEqual(runner(3.3));
    const clips = new Set<string>();
    for (let t = 0; t < 20; t += 0.1) {
      const { figures } = journeyFigures([runner(t)]);
      clips.add(figures[0]!.clip);
    }
    expect([...clips].sort()).toEqual(['carry', 'idle', 'walk']);
  });

  it('omezený pohyb: nosiči stojí ve dveřích a s nákladem v půli cesty, nikdo nejde', () => {
    const base = journeyFormation(j, { x: 1, z: 0 });
    const still = plunderRun(base, j, 5, true);
    expect(still.every((p) => p.speed === 0)).toBe(true);
    const at = new Map(still.map((p) => [p.key, p]));
    expect(Math.hypot(at.get('2')!.x - DOOR.x, at.get('2')!.z - DOOR.z)).toBeLessThan(1e-9);
    expect(at.get('3')!.work).toBe('carry');
    expect(plunderRun(base, j, 9, true)).toEqual(still);
  });

  it('bez plenění se nic nehýbe', () => {
    const still = journey({ pos: { x: 200, z: 62 }, arrived: true, men });
    const base = journeyFormation(still, { x: 1, z: 0 });
    expect(plunderRun(base, still, 5)).toEqual(base);
  });
});

// Zápalné šípy ve scéně (plán 2026-12-09-house-plunder – Úloha 11).
describe('zápalné šípy – střelci hloučku', () => {
  const HOUSE = { x: 240, z: 62 };
  const men = [
    man('1', false, true),
    man('2', false),
    man('3', false, false, false, { look: 'man' }),
    man('4', false, false, true),
  ];
  const j = journey({
    pos: { x: 200, z: 62 },
    arrived: true,
    men,
    arrows: { house: HOUSE, archers: 2 },
  });

  it('střílí jen střelci (muži rodu, nezranění) – šípy s plamenem k domu, klip luku', () => {
    const base = journeyFormation(j, { x: 0, z: 1 });
    // čelem k domu (na východ)
    expect(base.every((p) => p.hx > 0.9)).toBe(true);
    const from = new Set<string>();
    const clips = new Set<string>();
    for (let t = 0; t < 12; t += 0.1) {
      const r = shootFireArrows(base, j, t);
      for (const s of r.shots) {
        expect(s.kind).toBe('fire-arrow');
        expect(Math.hypot(s.to.x - HOUSE.x, s.to.z - HOUSE.z)).toBeLessThan(2);
        from.add(r.poses.find((p) => p.x === s.from.x && p.z === s.from.z)!.key);
      }
      for (const p of r.poses.filter((x) => x.key === '1'))
        clips.add(journeyFigures([p]).figures[0]!.clip);
    }
    expect([...from].sort()).toEqual(['1', '2']);
    expect([...clips].sort()).toEqual(['bow-draw', 'bow-release']);
  });

  it('bez šípů nestřílí nikdo', () => {
    const still = journey({ pos: { x: 200, z: 62 }, arrived: true, men });
    const base = journeyFormation(still, { x: 0, z: 1 });
    expect(shootFireArrows(base, still, 3).shots).toEqual([]);
  });
});

describe('kostel v útoku – muži u dveří, žebřík a šípy (plán 2026-12-10-church-attack – Úloha 12)', () => {
  const church = {
    id: 5,
    type: 'chancel' as const,
    dims: defaultChurchDims('chancel'),
    position: { x: 300, z: 100, rotation: 0 },
    progress: { foundation: 1, walls: 1, roof: 1, decor: 1 },
    decorated: true,
    built: true,
    priest: false,
    graves: 0,
  };
  const door = churchDoor(church.type, church.dims, church.position);
  const ROOF = { x: 300, z: 100 };
  const flat = (): number => 0;
  const men = [
    man('1', false, true),
    man('2', false),
    man('3', false),
    man('4', false),
    man('5', false),
    man('6', false, false, true),
  ];

  it('dveře vyrážejí nejvýš 4 muži naráz klipem sekery, venku čelem do kostela; ostatní čekají', () => {
    const j = journey({
      pos: { x: door.x - 2, z: door.z },
      men,
      churchWork: { kind: 'door', at: { x: door.x, z: door.z }, roof: ROOF },
    });
    const poses = journeyFormation(j, { x: 0, z: 1 });
    const working = poses.filter((p) => p.work === 'fell');
    expect(DOOR_FRONT_MEN).toBe(4);
    expect(working).toHaveLength(4);
    for (const p of poses) {
      // venku před západní zdí, čelem na východ do kostela
      expect(p.x).toBeLessThan(door.x);
      expect(p.hx).toBeCloseTo(1, 5);
    }
    // u dveří první řada – do 2 m
    for (const p of working) expect(Math.hypot(p.x - door.x, p.z - door.z)).toBeLessThan(2.5);
    expect(poses.find((p) => p.key === '6')!.work).toBeUndefined();
  });

  it('žebřík: u lesa ho tesá, nese na rameni, po zapálení je opřený o zeď a nosič stojí na střeše', () => {
    const one = [man('7', false, false, false, { look: 'man' })];
    const make = journey({
      pos: { x: 200, z: 100 },
      men: one,
      churchWork: { kind: 'ladder', phase: 'make', at: { x: 200, z: 100 }, roof: ROOF },
    });
    const atForest = journeyFormation(make, { x: 1, z: 0 });
    expect(atForest[0]!.work).toBe('fell');
    const lying = churchLadders(atForest, [make]);
    expect(lying).toHaveLength(1);
    expect(Math.abs(lying[0]!.up.y)).toBeLessThan(0.05);

    const carry = journey({
      pos: { x: 250, z: 100 },
      men: one,
      churchWork: { kind: 'ladder', phase: 'carry', at: { x: door.x, z: door.z }, roof: ROOF },
    });
    const walking = journeyFormation(carry, { x: 1, z: 0 });
    expect(walking[0]!.work).toBe('carry');
    const carried = churchLadders(walking, [carry])[0]!;
    // na rameni za nosičem, míří s ním vpřed
    expect(carried.lift).toBeGreaterThan(1);
    expect(carried.x).toBeLessThan(walking[0]!.x);
    expect(carried.up.x).toBeGreaterThan(0.9);
    // bez žebříku (cesta k lesu) nic
    const fetch = journey({
      men: one,
      churchWork: { kind: 'ladder', phase: 'fetch', at: { x: 200, z: 100 }, roof: ROOF },
    });
    expect(churchLadders(journeyFormation(fetch, { x: 1, z: 0 }), [fetch])).toEqual([]);

    const [up] = withChurchShapes(
      [
        journey({
          pos: { x: door.x - 1.5, z: door.z + 1 },
          men: one,
          churchWork: { kind: 'ladder', phase: 'up', at: { x: door.x, z: door.z }, roof: ROOF },
        }),
      ],
      [church],
      flat,
    );
    const work = up!.churchWork!;
    expect(work.ladder).toBeDefined();
    const leaned = churchLadders([], [up!])[0]!;
    // opřený o západní zeď u dveří – pata venku, míří nahoru ke zdi
    expect(leaned.x).toBeLessThan(door.x);
    expect(leaned.up.y).toBeGreaterThan(0.9);
    expect(leaned.up.x).toBeGreaterThan(0);
    const climber = journeyFormation(up!, { x: 1, z: 0 })[0]!;
    expect(climber.work).toBe('seed');
    expect(climber.lift).toBeGreaterThan(7);
    // na střeše za korunou západní zdi
    expect(climber.x).toBeGreaterThan(door.x);
    expect(journeyFigures([climber]).figures[0]!.lift).toBe(climber.lift);
  });

  it('zápalné šípy na střechu kostela – výš než na dům, kolem středu lodi', () => {
    const [j] = withChurchShapes(
      [
        journey({
          pos: { x: 260, z: 100 },
          arrived: true,
          men,
          churchWork: { kind: 'arrows', at: ROOF, roof: ROOF, archers: 2 },
        }),
      ],
      [church],
      flat,
    );
    const base = journeyFormation(j!, { x: 0, z: 1 });
    expect(base.every((p) => p.hx > 0.9)).toBe(true);
    const shots = [];
    for (let t = 0; t < 12; t += 0.1) shots.push(...shootFireArrows(base, j!, t).shots);
    expect(shots.length).toBeGreaterThan(0);
    for (const s of shots) {
      expect(s.toLift).toBeGreaterThan(7);
      expect(Math.hypot(s.to.x - ROOF.x, s.to.z - ROOF.z)).toBeLessThan(3.1);
    }
  });

  it('lidé vycházejí ze dveří: nově ukázaný hlouček ve dveřích jde ven a stojí venku', () => {
    const [j] = withChurchShapes(
      [journey({ pos: { x: door.x, z: door.z }, men: men.slice(1, 5) })],
      [church],
      flat,
    );
    expect(j!.doorOut).toBeDefined();
    const glide = new JourneyGlide();
    glide.set([j!], 0, false);
    const start = glide.at(0, false);
    for (const p of start.poses) expect(Math.hypot(p.x - door.x, p.z - door.z)).toBeLessThan(0.01);
    expect(glide.at(500, false).moving).toBe(true);
    const end = glide.at(60_000, false);
    // venku před dveřmi, nikdo ve zdi
    for (const p of end.poses) expect(p.x).toBeLessThan(door.x - 0.5);
    // hlouček daleko od dveří nevychází
    const [far] = withChurchShapes([journey({ pos: { x: 200, z: 100 } })], [church], flat);
    expect(far!.doorOut).toBeUndefined();
  });
});
