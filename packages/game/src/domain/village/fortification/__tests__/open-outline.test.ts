import { describe, expect, it } from 'vitest';
import type { Point } from '../../placement/polygon';
import type { RoadPoint } from '../../types';
import {
  addGate,
  autoGates,
  bandLine,
  fortBandPieces,
  fortificationCost,
  fortificationOutline,
  fortSections,
  fortSectionSpans,
  fortSegments,
  fortShapeError,
  fortWalls,
  gateAt,
  gateChord,
  insideQuad,
  openFortPoints,
  outlinePointAt,
  rerouteFortification,
  sampleCurve,
  sectionOf,
  sectionPieces,
  selfCrossing,
  spanAt,
  type FortGate,
  type FortOutline,
} from '..';
import type { Fortification } from '../types';
import { fortsContaining } from '../defense';
import { refugeCapacity } from '../refuge';

// Otevřená hradba (fortifications.md – Opevnění opřené o terén, Návrh hradby přes šíji): čára od
// srázu k srázu místo uzavřeného obvodu – délka, úseky, brány, pás vpravo ve směru bodů a stěny
// bez uzavírací hrany. Uzavřený obvod zůstává beze změny.

const GEO = { size: 128, cellSizeM: 15 };

/** Rovná čára 80 m od západu k východu – vnitřek (vpravo ve směru bodů) je na jihu (−z). */
const STRAIGHT: Point[] = [
  [-40, 0],
  [40, 0],
];

/** Čára do mírného oblouku přes čtyři body. */
const ARC: Point[] = [
  [-60, 0],
  [-20, 12],
  [20, 12],
  [60, 0],
];

function open(points: readonly Point[], kind: FortOutline['kind'] = 'palisade'): FortOutline {
  const outline = fortificationOutline(points, kind, true);
  if (!outline) throw new Error('čára nemá tvar');
  return outline;
}

/** Leží bod v některém kusu pásu čáry? */
function inBand(outline: FortOutline, x: number, z: number): boolean {
  return fortBandPieces(outline).some((p) => insideQuad(p.corners, x, z));
}

function fortOf(points: Point[], count: number, gates: FortGate[] = []): Fortification {
  return {
    id: 1,
    points,
    open: true,
    kind: 'palisade',
    segments: Array.from({ length: count }, (_, index) => ({ index, builtDay: 0, state: 1 })),
    gates,
  };
}

const road = (...points: [number, number][]): RoadPoint[] => points.map(([x, z]) => ({ x, z }));

describe('otevřená hradba – křivka a úseky', () => {
  it('rovná čára 80 m má pět úseků po 16 m a kusů o jeden míň než bodů', () => {
    const outline = open(STRAIGHT);
    expect(outline.open).toBe(true);
    expect(outline.lengthM).toBeCloseTo(80, 9);
    expect(outline.segmentStarts).toHaveLength(6);
    expect(outline.runs).toHaveLength(outline.polyline.length - 1);
    expect(outline.segmentStarts[0]).toBe(0);
    expect(outline.segmentStarts[5]).toBe(outline.runs.length);
    expect(outline.stations[0]).toBe(0);
    expect(outline.stations[outline.stations.length - 1]).toBe(outline.lengthM);
    expect(outline.polyline[0]).toEqual([-40, 0]);
    expect(outline.polyline[outline.polyline.length - 1]).toEqual([40, 0]);
    expect(outline.areaM2).toBe(0);
    expect(outline.innerAreaM2).toBe(0);
    const shapes = fortSegments(outline);
    expect(shapes).toHaveLength(5);
    for (const shape of shapes) expect(shape.lengthM).toBeCloseTo(16, 9);
    expect(shapes[0]!.path[0]).toEqual([-40, 0]);
    // poslední úsek končí koncem čáry, ne návratem na začátek
    const last = shapes[4]!.path;
    expect(last[last.length - 1]).toEqual([40, 0]);
    expect(shapes.reduce((sum, s) => sum + s.lengthM, 0)).toBeCloseTo(outline.lengthM, 9);
  });

  it('čára do oblouku prochází body v zadaném pořadí a nespojuje konce', () => {
    const outline = open(ARC);
    expect(outline.points).toEqual(ARC);
    expect(outline.lengthM).toBeGreaterThan(120);
    expect(outline.lengthM).toBeLessThan(135);
    expect(outline.runs).toHaveLength(outline.polyline.length - 1);
    expect(outline.segmentStarts[outline.segmentStarts.length - 1]).toBe(outline.runs.length);
    for (const p of ARC) {
      const near = Math.min(
        ...outline.polyline.map((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1])),
      );
      expect(near).toBeLessThan(1e-9);
    }
    // žádný kus nevede z konce zpět na začátek
    for (const run of outline.runs) expect(run.line.length).toBeLessThan(2);
    const shapes = fortSegments(outline);
    expect(shapes.length).toBe(Math.round(outline.lengthM / 15));
    expect(shapes.reduce((sum, s) => sum + s.lengthM, 0)).toBeCloseTo(outline.lengthM, 6);
  });

  it('vzorkování otevřené křivky obsahuje poslední bod a blízké body se vynechají bez změny pořadí', () => {
    const raw = sampleCurve(ARC, 1.5, true);
    expect(raw[0]).toEqual(ARC[0]);
    expect(raw[raw.length - 1]).toEqual(ARC[3]);
    expect(
      openFortPoints([
        [10, 0],
        [10.01, 0],
        [0, 0],
        [0, 0.05],
        [-10, 0],
      ]),
    ).toEqual([
      [10, 0],
      [0, 0],
      [-10, 0],
    ]);
  });

  it('poloha mimo délku se nezabalí – ořízne se na konce čáry', () => {
    const outline = open(STRAIGHT);
    expect(outlinePointAt(outline, -5)).toEqual([-40, 0]);
    expect(outlinePointAt(outline, 0)).toEqual([-40, 0]);
    expect(outlinePointAt(outline, outline.lengthM)).toEqual([40, 0]);
    expect(outlinePointAt(outline, outline.lengthM + 5)).toEqual([40, 0]);
    const mid = outlinePointAt(outline, 40);
    expect(mid[0]).toBeCloseTo(0, 9);
    expect(mid[1]).toBeCloseTo(0, 9);
  });
});

describe('otevřená hradba – kontrola tvaru', () => {
  it('dva body projdou, jeden ne; plocha se nekontroluje', () => {
    expect(fortShapeError(open(STRAIGHT))).toBeNull();
    expect(fortShapeError(open(ARC))).toBeNull();
    expect(fortificationOutline([[0, 0]], 'palisade', true)).toBeNull();
    expect(fortShapeError(fortificationOutline([[0, 0]], 'palisade', true))).toEqual({
      error: 'too-few',
    });
    // uzavřený obvod se dvěma body dál neexistuje
    expect(fortificationOutline(STRAIGHT, 'palisade')).toBeNull();
  });

  it('ostrý ohyb neprojde', () => {
    const sharp = open([
      [-40, 0],
      [0, 0],
      [-40, 3],
    ]);
    expect(fortShapeError(sharp)?.error).toBe('sharp');
  });

  it('čára, která kříží sama sebe, neprojde; uzavírací úsečka se nepočítá', () => {
    const loop = open(
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [50, 100],
        [50, -50],
      ],
      'fence',
    );
    expect(fortShapeError(loop)?.error).toBe('crossing');
    const bow: Point[] = [
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10],
    ];
    expect(selfCrossing(bow, true)).not.toBeNull();
    const cee: Point[] = [
      [0, 0],
      [10, 0],
      [0, 10],
      [10, 10],
    ];
    // uzavírací úsečka (10, 10) → (0, 0) kříží prostřední kus jen u uzavřené čáry
    expect(selfCrossing(cee)).not.toBeNull();
    expect(selfCrossing(cee, true)).toBeNull();
  });
});

describe('otevřená hradba – brány', () => {
  it('brána na krajním úseku nesahá přes konec čáry', () => {
    const outline = open(STRAIGHT);
    const shapes = fortSegments(outline);
    // cesta kříží čáru 1 m od začátku a 0,5 m před koncem
    const gates = autoGates(outline, [road([-39, -20], [-39, 20]), road([39.5, -20], [39.5, 20])], {
      x: 0,
      z: -30,
    });
    expect(gates.map((g) => g.segment)).toEqual([0, 4]);
    const first = gateChord(outline, shapes[0]!, gates[0]!);
    expect(first.fromM).toBeGreaterThanOrEqual(0);
    expect(first.a[0]).toBeGreaterThanOrEqual(-40);
    expect(first.toM - first.fromM).toBeCloseTo(4, 6);
    const last = gateChord(outline, shapes[4]!, gates[1]!);
    expect(last.toM).toBeLessThanOrEqual(outline.lengthM);
    expect(last.b[0]).toBeLessThanOrEqual(40);
    expect(last.toM - last.fromM).toBeCloseTo(4, 6);
  });

  it('čára bez cesty má jednu bránu nejblíž kotvě a hráč přidá další', () => {
    const outline = open(STRAIGHT);
    const gates = autoGates(outline, [], { x: 30, z: -20 });
    expect(gates).toHaveLength(1);
    expect(gates[0]!.segment).toBe(4);
    const added = addGate(outline, gates, { x: -38, z: 0.5 });
    if ('error' in added) throw new Error(added.error);
    expect(added.map((g) => g.segment)).toEqual([0, 4]);
    expect(addGate(outline, gates, { x: -60, z: 0 })).toEqual({ error: 'off-outline' });
  });

  it('úseky mezi branami končí na koncích čáry', () => {
    const outline = open(STRAIGHT);
    const shapes = fortSegments(outline);
    const lengths = shapes.map((s) => s.lengthM);
    const gates = [gateAt(outline, shapes[1]!, 8), gateAt(outline, shapes[3]!, 8)];
    const fort = fortOf(STRAIGHT, 5, gates);
    expect(fortSections(fort)).toEqual([
      { segments: [0], gateSegment: null },
      { segments: [1, 2], gateSegment: 1 },
      { segments: [3, 4], gateSegment: 3 },
    ]);
    expect(sectionOf(fort, 4)?.gateSegment).toBe(3);
    // týž tvar jako uzavřený obvod by úsek poslední brány vedl přes začátek
    const closed: Fortification = { ...fort };
    delete closed.open;
    expect(fortSections(closed)[1]).toEqual({ segments: [3, 4, 0], gateSegment: 3 });
    const spans = fortSectionSpans(lengths, gates, true);
    expect(spans.map((s) => s.gateSegment)).toEqual([null, 1, 3]);
    expect(spans[0]).toMatchObject({ fromM: 0, lengthM: 22, segments: [0, 1] });
    expect(spans[1]).toMatchObject({ fromM: 26, lengthM: 28, segments: [1, 2, 3] });
    expect(spans[2]).toMatchObject({ fromM: 58, lengthM: 22, segments: [3, 4] });
    expect(spanAt(spans, 80, 80, true)?.gateSegment).toBe(3);
    expect(spanAt(spans, 0, 80, true)?.gateSegment).toBeNull();
    expect(spanAt(spans, 24, 80, true)).toBeNull();
    expect(sectionPieces(lengths, gates, null, true)).toEqual([
      { index: 0, lengthM: 16 },
      { index: 1, part: 'before', lengthM: 6 },
    ]);
    expect(sectionPieces(lengths, gates, 3, true)).toEqual([
      { index: 3, part: 'after', lengthM: 6 },
      { index: 4, lengthM: 16 },
    ]);
    // čára bez brány je jeden úsek
    expect(fortSections(fortOf(STRAIGHT, 5))).toEqual([
      { segments: [0, 1, 2, 3, 4], gateSegment: null },
    ]);
    expect(fortSectionSpans(lengths, [], true)).toEqual([
      { gateSegment: null, fromM: 0, lengthM: 80, segments: [0, 1, 2, 3, 4] },
    ]);
  });

  it('úsek mezi branami jde vést jinudy, konce čáry zůstanou', () => {
    const outline = open(STRAIGHT);
    const shapes = fortSegments(outline);
    const gates = [gateAt(outline, shapes[1]!, 8), gateAt(outline, shapes[3]!, 8)];
    const fort = fortOf(STRAIGHT, 5, gates);
    fort.segments[2]!.demolishedDay = 5;
    fort.segments[1]!.demolishedAfterGate = 5;
    fort.segments[3]!.demolishedBeforeGate = 5;
    const section = sectionOf(fort, 2)!;
    const result = rerouteFortification(fort, GEO, section, [[0, 6]], 9);
    if ('reason' in result) throw new Error(result.reason);
    expect(result.fort.open).toBe(true);
    const next = open(result.fort.points!);
    expect(next.polyline[0]).toEqual([-40, 0]);
    expect(next.polyline[next.polyline.length - 1]).toEqual([40, 0]);
    expect(next.lengthM).toBeGreaterThan(80);
    expect(result.fort.gates).toHaveLength(2);
    expect(result.fort.segments).toHaveLength(fortSegments(next).length);
    // krajní díly stojí dál, díly nového úseku jsou mezera
    expect(result.fort.segments[0]!.demolishedDay).toBeUndefined();
    const inner = sectionOf(result.fort, result.gateSegment)!.segments.slice(1);
    for (const i of inner) expect(result.fort.segments[i]!.demolishedDay).toBe(9);
  });
});

describe('otevřená hradba – pás a stěny', () => {
  it('pás leží vpravo ve směru bodů a končí kolmým čelem na koncích čáry', () => {
    const outline = open(STRAIGHT);
    expect(inBand(outline, 0, -1)).toBe(true);
    expect(inBand(outline, 0, 1)).toBe(false);
    expect(inBand(outline, -39.9, -1)).toBe(true);
    expect(inBand(outline, 39.9, -1)).toBe(true);
    expect(inBand(outline, -40.2, -1)).toBe(false);
    expect(inBand(outline, 40.2, -1)).toBe(false);
    for (const piece of fortBandPieces(outline)) {
      for (const [x, z] of piece.corners) {
        expect(x).toBeGreaterThanOrEqual(-40 - 1e-9);
        expect(x).toBeLessThanOrEqual(40 + 1e-9);
        expect(z).toBeLessThanOrEqual(1e-9);
        expect(z).toBeGreaterThanOrEqual(-outline.bandM - 1e-9);
      }
    }
    // opačné pořadí bodů = pás na opačné straně
    const reversed = open([...STRAIGHT].reverse());
    expect(inBand(reversed, 0, 1)).toBe(true);
    expect(inBand(reversed, 0, -1)).toBe(false);
  });

  it('čára rovnoběžná s křivkou na koncích neuhýbá ke druhému konci', () => {
    const outline = open(ARC);
    const count = outline.segmentStarts.length - 1;
    const head = bandLine(outline, 0, 2)[0]!;
    const tail = bandLine(outline, count - 1, 2);
    const first = outline.runs[0]!.line;
    const last = outline.runs[outline.runs.length - 1]!.line;
    // posun přesně po normále krajního kusu (vpravo), délka 2 m
    expect(head[0]).toBeCloseTo(ARC[0]![0] + first.dz * 2, 9);
    expect(head[1]).toBeCloseTo(ARC[0]![1] - first.dx * 2, 9);
    const end = tail[tail.length - 1]!;
    expect(end[0]).toBeCloseTo(ARC[3]![0] + last.dz * 2, 9);
    expect(end[1]).toBeCloseTo(ARC[3]![1] - last.dx * 2, 9);
  });

  it('stěny nemají uzavírací hranu a objížďka vede kolem obou konců', () => {
    const outline = open(STRAIGHT);
    const gate = gateAt(outline, fortSegments(outline)[2]!, 8);
    const walls = fortWalls(GEO, fortOf(STRAIGHT, 5, [gate]));
    expect(walls.walls.length).toBeGreaterThan(0);
    expect(walls.gates).toHaveLength(1);
    for (const quad of [...walls.walls, ...walls.gates]) {
      for (const [x, z] of quad) {
        expect(Math.abs(x)).toBeLessThanOrEqual(40 + 1e-9);
        expect(z).toBeLessThanOrEqual(1e-9);
        expect(z).toBeGreaterThanOrEqual(-outline.bandM - 1e-9);
      }
    }
    // vně (na severu) stěna není nikde, uvnitř ano – kromě otvoru brány
    const blocked = (x: number, z: number): boolean =>
      walls.walls.some((quad) => insideQuad(quad, x, z));
    expect(blocked(-20, -0.5)).toBe(true);
    expect(blocked(-20, 0.5)).toBe(false);
    expect(blocked(0, -0.5)).toBe(false);
    const detour = walls.detour ?? [];
    expect(detour[0]).toEqual([-41, 0]);
    expect(detour[detour.length - 1]).toEqual([41, 0]);
    // ostatní body objížďky leží vně (vlevo ve směru bodů)
    for (const [, z] of detour.slice(1, -1)) expect(z).toBeCloseTo(1, 9);
  });

  it('plochu a vnitřek otevřená čára z křivky nemá', () => {
    const fort = fortOf(ARC, fortSegments(open(ARC)).length);
    expect(refugeCapacity(GEO, fort)).toBe(0);
    expect(fortsContaining(GEO, [fort], [{ x: 0, z: 5 }])).toEqual([null]);
  });
});

describe('otevřená hradba – cena a uzavřený obvod', () => {
  it('cena jde podle délky stejně jako u obvodu', () => {
    const outline = open(STRAIGHT);
    const whole = fortificationCost('palisade', outline.lengthM);
    const bySegments = fortSegments(outline)
      .map((s) => fortificationCost('palisade', s.lengthM))
      .reduce((sum, c) => ({
        laborManDays: sum.laborManDays + c.laborManDays,
        logs: sum.logs + c.logs,
        stoneM3: sum.stoneM3 + c.stoneM3,
      }));
    expect(bySegments.laborManDays).toBeCloseTo(whole.laborManDays, 6);
    expect(bySegments.logs).toBeCloseTo(whole.logs, 6);
    expect(whole).toEqual(fortificationCost('palisade', 80));
  });

  it('uzavřený obvod se stejnými body je beze změny a paměť rozlišuje čáru od obvodu', () => {
    const ring: Point[] = [
      [0, 40],
      [40, 0],
      [0, -40],
      [-40, 0],
    ];
    const closed = fortificationOutline(ring, 'palisade');
    expect(closed).not.toBeNull();
    expect(fortificationOutline(ring, 'palisade', false)).toBe(closed);
    expect(closed!.open).toBe(false);
    expect(closed!.runs).toHaveLength(closed!.polyline.length);
    expect(closed!.segmentStarts[closed!.segmentStarts.length - 1]).toBe(closed!.polyline.length);
    expect(closed!.areaM2).toBeGreaterThan(900);
    // obvod je kruh o poloměru ≈ 40 m, čára přes tytéž body jen jeho tři čtvrtiny
    const line = open(ring);
    expect(line).not.toBe(closed);
    expect(line.lengthM).toBeLessThan(closed!.lengthM * 0.8);
    expect(fortificationOutline(ring, 'palisade')).toBe(closed);
    expect(fortificationOutline(ring, 'palisade', true)).toBe(line);
    // poloha za koncem se u obvodu dál zabalí
    expect(outlinePointAt(closed!, closed!.lengthM + 1)).toEqual(outlinePointAt(closed!, 1));
  });
});
