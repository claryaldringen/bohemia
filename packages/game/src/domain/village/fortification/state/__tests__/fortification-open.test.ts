// Otevřená hradba opřená o terén (fortifications.md – Opevnění opřené o terén, Návrh hradby přes
// šíji): založení akcí, strana vnitřku, stavba po úsecích a co je uvnitř podle uzávěry.
import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../../calendar';
import { packObstacles } from '../../../../landscape';
import {
  enclosedSide,
  enclosureAreaM2,
  fortEnclosed,
  villageEnclosure,
} from '../../../../war/fort-enclosure';
import { foundVillage } from '../../../core/actions';
import { advanceVillage } from '../../../core/simulate';
import { applyBuildIntent } from '../../../buildings/build-intent';
import {
  FORT_LEAD_SECTION,
  fortificationCost,
  fortificationOutline,
  fortSections,
  fortSegments,
  fortsContaining,
  refugeCapacity,
  sectionKey,
  sectionOf,
  sectionPieces,
} from '../..';
import {
  FORT_LINE_TOO_FEW,
  FORT_TOUCHES,
  checkFortificationPlacement,
} from '../../../placement/placement-fortifications';
import { placementVillageOf } from '../../../placement/placement-village';
import type { Point } from '../../../placement/polygon';
import { villageSeat } from '../../../people/seat';
import type { Fortification, VillageState } from '../../../types';
import { makeLandscape } from '../../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../../__tests__/village-fixtures';
import { outlineCenter, sectionDemolition, startFortification } from '../fortifications';
import { orientOpenFort } from '../fortification-open';

const DAY = dayIndexOf({ year: 600, month: 3, day: 15 });
const EMPTY = packObstacles([], 16, 15);
/** Dvorec na jihozápadě – pod čarou z = 30 (a mimo plošinu `plateau`). */
const FAR = { x: -90, z: -90, rotation: 0 };
const meadow = makeLandscape();
/**
 * Plošina 30 m nad okolím v pruhu políček x = 5–10 (svět ≈ −37,5…37,5 m) od políčka y = 5 po
 * okraj mapy y = 15: po třech stranách sráz, čtvrtou stranou se z ní dojde na okraj mapy.
 */
const plateau = makeLandscape({ height: (x, y) => (x >= 5 && x <= 10 && y >= 5 ? 30 : 0) });

/** Čára 80 m přes louku, západ → východ (jih – dvorec – je vpravo ve směru bodů). */
const LINE: Point[] = [
  [-40, 30],
  [40, 30],
];
const reversed = (points: readonly Point[]): Point[] => [...points].reverse();

function village(logs = 600): VillageState {
  const s = withBuiltFirstDwelling(foundVillage({ seed: 5, day: DAY, dwellingPosition: FAR }));
  s.woodLogs = logs;
  return s;
}

function start(
  state: VillageState,
  points: readonly Point[],
  landscape = meadow,
  kind: 'fence' | 'palisade' = 'palisade',
): VillageState {
  const r = startFortification(state, state.lastDay, landscape, EMPTY, {
    points,
    kind,
    open: true,
  });
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** Je bod vpravo od úsečky z prvního do posledního bodu čáry (x východ, z sever)? */
function rightOf(points: readonly Point[], p: { x: number; z: number }): boolean {
  const a = points[0]!;
  const b = points[points.length - 1]!;
  return (p.x - a[0]) * (b[1] - a[1]) - (p.z - a[1]) * (b[0] - a[0]) > 0;
}

describe('založení otevřené hradby', () => {
  it('uloží open, díly ≈ 15 m, bránu jako obvod a cenu podle délky čáry', () => {
    const s = start(village(), LINE);
    const fort = s.fortifications![0]!;
    expect(fort.open).toBe(true);
    expect(fort.points).toEqual(LINE);
    const outline = fortificationOutline(fort.points!, fort.kind, true)!;
    expect(outline.lengthM).toBeCloseTo(80, 6);
    const shapes = fortSegments(outline);
    expect(fort.segments.map((x) => x.index)).toEqual(shapes.map((x) => x.index));
    expect(fort.segments).toHaveLength(5);
    for (const shape of shapes) expect(shape.lengthM).toBeCloseTo(16, 6);
    // bez cest jedna brána v dílu nejblíž dvorci – jako u obvodu
    expect(fort.gates).toHaveLength(1);
    const c = s.constructions.find((x) => x.fortificationId === fort.id)!;
    expect(c.fortWork).toBe('build');
    expect(c.fortSegments!.map((x) => x.index).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    let labor = 0;
    let logs = 0;
    for (const shape of shapes) {
      const cost = fortificationCost('palisade', shape.lengthM);
      labor += cost.laborManDays;
      logs += cost.logs;
    }
    // klády z hromady – cena je jen práce úseků podle délky
    expect(c.cost).toBeCloseTo(labor, 6);
    expect(600 - s.woodLogs!).toBe(Math.ceil(logs - 1e-9));
  });

  it('čára, která nic neuzavírá, projde – vnitřek je strana ke dvorci, ať hráč kreslí kterýmkoli směrem', () => {
    const base = village();
    const seat = villageSeat(base)!.position;
    const a = start(base, LINE).fortifications![0]!;
    const b = start(base, reversed(LINE)).fortifications![0]!;
    expect(b.points).toEqual(a.points);
    expect(rightOf(a.points!, seat)).toBe(true);
    // nic neuzavírá: uzávěra je, plocha žádná
    const enc = villageEnclosure(meadow, { fortifications: [a] }, DAY)!;
    expect(fortEnclosed(enc, 0)).toBe(false);
    expect(refugeCapacity(meadow, a, enc, 0)).toBe(0);
    expect(fortsContaining(meadow, [a], [{ x: 0, z: 0 }], enc)).toEqual([null]);
  });

  it('stejně přes záměr stavby (správce) a neplatné body odmítne kontrola', () => {
    const base = village();
    const r = applyBuildIntent(
      base,
      base.lastDay,
      meadow,
      EMPTY,
      { kind: 'fortification', points: reversed(LINE), fortKind: 'palisade', open: true },
      'player',
    );
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.fortifications![0]!.open).toBe(true);
    expect(r.state.fortifications![0]!.points).toEqual(LINE);
    const one = startFortification(base, base.lastDay, meadow, EMPTY, {
      points: [[0, 0]],
      kind: 'palisade',
      open: true,
    });
    expect(one).toEqual({ ok: false, reason: FORT_LINE_TOO_FEW });
    const bad = startFortification(base, base.lastDay, meadow, EMPTY, {
      points: [[0, Number.NaN]] as Point[],
      kind: 'palisade',
      open: true,
    });
    expect(bad.ok).toBe(false);
  });

  it('stavba po úsecích doběhne – všechny díly čáry stojí', () => {
    let s = start(village(), LINE, meadow, 'fence');
    for (
      let d = 0;
      d < 400 && s.fortifications![0]!.segments.some((x) => x.builtDay === null);
      d += 5
    ) {
      s = advanceVillage(s, s.lastDay + 5, EMPTY, meadow);
    }
    const fort = s.fortifications![0]!;
    expect(fort.open).toBe(true);
    expect(fort.segments.every((x) => typeof x.builtDay === 'number')).toBe(true);
    expect(s.constructions.some((c) => c.fortificationId === fort.id)).toBe(false);
  });

  it('střed pro kácení leží v půli čáry posunutý dovnitř o šířku pásu', () => {
    const outline = fortificationOutline(LINE, 'palisade', true)!;
    const center = outlineCenter(outline);
    expect(center.x).toBeCloseTo(0, 6);
    expect(center.z).toBeCloseTo(30 - outline.bandM, 6);
  });
});

describe('umístění otevřené čáry', () => {
  it('nesmí se dotknout jiného opevnění ani ležet v něm; vedle projde', () => {
    const s = start(village(), LINE);
    const place = placementVillageOf(s, s.lastDay);
    const check = (points: Point[]): ReturnType<typeof checkFortificationPlacement> =>
      checkFortificationPlacement(
        meadow,
        place,
        EMPTY,
        points,
        'palisade',
        undefined,
        undefined,
        true,
        true,
      );
    // kříží stojící čáru
    expect(
      check([
        [0, 0],
        [0, 60],
      ]).reason,
    ).toBe(FORT_TOUCHES);
    // rovnoběžná o 30 m dál projde; konec čáry se přes začátek neobaluje
    expect(
      check([
        [-40, 60],
        [40, 60],
      ]).ok,
    ).toBe(true);
    // uzavřený obvod kolem čáry ne
    const ring: Point[] = [
      [-70, 0],
      [-70, 80],
      [70, 80],
      [70, 0],
    ];
    expect(checkFortificationPlacement(meadow, place, EMPTY, ring, 'palisade').reason).toBe(
      FORT_TOUCHES,
    );
  });
});

describe('strana vnitřku podle uzávěry a co je uvnitř', () => {
  // čára přes plošinu od srázu k srázu; kterým směrem leží uzavřená část, určí uzávěra
  const across = (z: number): Point[] => [
    [-36, z],
    [36, z],
  ];

  it('body zadané kterýmkoli směrem skončí vnitřkem vpravo, i když dvorec leží na druhé straně', () => {
    // dvorec jednou na jihu, jednou na severu – vždy mimo plošinu, na jedné straně čáry
    const seats = [-90, 90].map((z) =>
      withBuiltFirstDwelling(
        foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: -90, z, rotation: 0 } }),
      ),
    );
    for (const z of [-20, 20]) {
      const [a, north] = seats.map((v) => orientOpenFort(v, DAY, plateau, across(z), 'palisade'));
      // uzávěra rozhodne stejně, ať dvorec leží kdekoli (na louce by ho čára následovala)
      expect(north).toEqual(a);
      expect(orientOpenFort(seats[1]!, DAY, meadow, across(z), 'palisade')).toEqual(
        reversed(orientOpenFort(seats[0]!, DAY, meadow, across(z), 'palisade')),
      );
      const b = orientOpenFort(seats[0]!, DAY, plateau, reversed(across(z)), 'palisade');
      expect(b).toEqual(a);
      const fort: Fortification = {
        id: 1,
        points: a!,
        open: true,
        kind: 'palisade',
        segments: [],
        gates: [],
      };
      const enc = villageEnclosure(plateau, { fortifications: [fort] }, DAY)!;
      expect(fortEnclosed(enc, 0)).toBe(true);
      expect(
        enclosedSide(
          enc,
          a!.map((p) => ({ x: p[0], z: p[1] })),
        ),
      ).toBe('right');
    }
  });

  it('akce uloží otočené body; fortsContaining a refugeCapacity čtou uzávěru', () => {
    const base = village();
    const points = orientOpenFort(base, DAY, plateau, across(20), 'palisade');
    const s = start(base, reversed(points), plateau);
    const fort = s.fortifications![0]!;
    expect(fort.points).toEqual(points);
    const enc = villageEnclosure(plateau, s, s.lastDay)!;
    // z paměti – tentýž stav a den, tatáž uzávěra
    expect(villageEnclosure(plateau, s, s.lastDay)).toBe(enc);
    const area = enclosureAreaM2(enc, 0);
    expect(area).toBeGreaterThan(1000);
    expect(refugeCapacity(plateau, fort, enc, 0)).toBe(area);
    expect(refugeCapacity(plateau, fort)).toBe(0);
    // bod 15 m vpravo od čáry (uvnitř) a 15 m vlevo (na plošině, ale před hradbou)
    const dir = points[1]![0] > points[0]![0] ? 1 : -1;
    const inside = { x: 0, z: 20 - 15 * dir };
    const before = { x: 0, z: 20 + 15 * dir };
    expect(fortsContaining(plateau, [fort], [inside, before, { x: -90, z: -90 }], enc)).toEqual([
      0,
      null,
      null,
    ]);
    expect(fortsContaining(plateau, [fort], [inside])).toEqual([null]);
  });

  it('ves bez otevřené hradby uzávěru nepočítá', () => {
    const base = village();
    expect(villageEnclosure(meadow, base, DAY)).toBeNull();
    const ring: Point[] = [
      [-30, 0],
      [-30, 60],
      [30, 60],
      [30, 0],
    ];
    const r = startFortification(base, base.lastDay, meadow, EMPTY, {
      points: ring,
      kind: 'palisade',
    });
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.fortifications![0]!.open).toBeUndefined();
    expect(villageEnclosure(meadow, r.state, DAY)).toBeNull();
    expect(fortsContaining(meadow, r.state.fortifications!, [{ x: 0, z: 30 }], null)).toEqual([0]);
    expect(refugeCapacity(meadow, r.state.fortifications![0]!)).toBeGreaterThan(0);
  });
});

describe('úsek před první branou otevřené čáry', () => {
  it('s první branou v dílu 0 se najde zástupným dílem a jde zbořit', () => {
    let s = start(village(), LINE, meadow, 'fence');
    for (
      let d = 0;
      d < 400 && s.fortifications![0]!.segments.some((x) => x.builtDay === null);
      d += 5
    ) {
      s = advanceVillage(s, s.lastDay + 5, EMPTY, meadow);
    }
    const fort = s.fortifications![0]!;
    const shapes = fortSegments(fortificationOutline(fort.points!, fort.kind, true)!);
    const lengths = shapes.map((x) => x.lengthM);
    // brána uprostřed dílu 0
    const gate0 = { ...fort.gates[0]!, segment: 0, offsetM: lengths[0]! / 2 };
    const gated: Fortification = { ...fort, gates: [gate0] };
    const sections = fortSections(gated);
    expect(sections).toEqual([
      { segments: [], gateSegment: null },
      { segments: [0, 1, 2, 3, 4], gateSegment: 0 },
    ]);
    expect(sections.map(sectionKey)).toEqual([FORT_LEAD_SECTION, 0]);
    expect(sectionOf(gated, FORT_LEAD_SECTION)).toEqual(sections[0]);
    expect(sectionOf(gated, 0)).toEqual(sections[1]);
    expect(sectionPieces(lengths, gated.gates, null, true).map((p) => [p.index, p.part])).toEqual([
      [0, 'before'],
    ]);
    const state: VillageState = { ...s, fortifications: [gated] };
    const lead = sectionDemolition(state, meadow, {
      fortificationId: fort.id,
      segment: FORT_LEAD_SECTION,
    });
    const rest = sectionDemolition(state, meadow, { fortificationId: fort.id, segment: 0 });
    if ('reason' in lead || 'reason' in rest) throw new Error('úsek nejde zbořit');
    expect(lead.laborManDays).toBeGreaterThan(0);
    expect(rest.laborManDays).toBeGreaterThan(lead.laborManDays);
    // obvod a čára bez brány zástupný díl neznají
    expect(sectionOf({ ...gated, gates: [] }, FORT_LEAD_SECTION)).toBeNull();
    expect(sectionOf({ segments: fort.segments, gates: [gate0] }, FORT_LEAD_SECTION)).toBeNull();
  });

  it('s první branou dál je úsek před ní z celých dílů a pozná se prvním dílem', () => {
    const segments = [0, 1, 2, 3].map((index) => ({ index, builtDay: 0, state: 1 }));
    const gate = { segment: 2, offsetM: 5, x: 0, z: 0 };
    const sections = fortSections({ segments, gates: [gate], open: true });
    expect(sections).toEqual([
      { segments: [0, 1], gateSegment: null },
      { segments: [2, 3], gateSegment: 2 },
    ]);
    expect(sections.map(sectionKey)).toEqual([0, 2]);
  });
});
