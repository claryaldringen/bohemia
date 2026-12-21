import { describe, expect, it } from 'vitest';
import {
  fortificationOutline,
  fortSegments,
  type FortKind,
  type Fortification,
} from '@bohemia/game';
import { sceneFortification, type SceneFortification } from '../../fort-view';
import {
  ditchCuts,
  fortFenceStage,
  fortGateInstances,
  insetLine,
  palisadeLayout,
  perimeterSamples,
  rampartAt,
  rampartLooks,
  STAKES_PER_M,
  walkwayLayout,
} from '../fortification-layout';
import { RAMPART_COLUMNS, rampartMeshData } from '../rampart-mesh';
import { fortBandRings, fortSectionRings } from '../selection-highlight';

// Otevřená hradba ve scéně (fortifications.md – Opevnění opřené o terén, Návrh hradby přes šíji):
// čára se kreslí od prvního bodu po poslední – nic nespojuje poslední bod s prvním.

/** Oblouk – půlkruh o poloměru 40 m; tětiva mezi konci vede daleko od čáry. */
const ARC: [number, number][] = Array.from({ length: 9 }, (_, k): [number, number] => {
  const t = (k / 8) * Math.PI;
  return [100 - Math.cos(t) * 40, 100 + Math.sin(t) * 40];
});
/** Střed tětivy mezi konci oblouku – tudy by vedla hradba, kdyby se čára uzavřela. */
const CHORD_MID = { x: 100, z: 100 };

function openFort(kind: FortKind, gateSegment: number | null = null): SceneFortification {
  const outline = fortificationOutline(ARC, kind, true);
  if (!outline) throw new Error('čára testu');
  const shapes = fortSegments(outline);
  const gate = gateSegment === null ? null : shapes[gateSegment]!.line;
  const fort: Fortification = {
    id: 9,
    points: ARC,
    open: true,
    kind,
    segments: shapes.map((s) => ({ index: s.index, builtDay: 0, state: 1 })),
    gates: gate
      ? [
          {
            segment: gateSegment!,
            offsetM: gate.length / 2,
            x: gate.x + (gate.dx * gate.length) / 2,
            z: gate.z + (gate.dz * gate.length) / 2,
          },
        ]
      : [],
  };
  return sceneFortification(
    fort,
    outline,
    shapes.map(() => ({ age: 1 })),
    { building: false },
  );
}

const total = (f: SceneFortification): number => f.shapes.reduce((s, x) => s + x.lengthM, 0);
const fromChord = (p: { x: number; z: number }): number =>
  Math.hypot(p.x - CHORD_MID.x, p.z - CHORD_MID.z);

describe('otevřená hradba ve scéně', () => {
  it('pohled nese open a obrys bez uzavření', () => {
    const f = openFort('palisade');
    expect(f.open).toBe(true);
    expect(f.outline[0]).not.toEqual(f.outline[f.outline.length - 1]);
    expect(f.outline[f.outline.length - 1]![0]).toBeCloseTo(ARC[8]![0], 6);
  });

  it('vzorky okraje vedou od prvního bodu po poslední, dovnitř je vpravo ve směru bodů', () => {
    const f = openFort('palisade');
    const samples = perimeterSamples(f, 0.5);
    const first = samples[0]!;
    const last = samples[samples.length - 1]!;
    expect([first.x, first.z]).toEqual([ARC[0]![0], ARC[0]![1]]);
    expect(last.x).toBeCloseTo(ARC[8]![0], 6);
    expect(last.z).toBeCloseTo(ARC[8]![1], 6);
    expect(last.s).toBeCloseTo(total(f), 3);
    expect(last.segment).toBe(f.shapes.length - 1);
    // oblouk jde od západu přes sever na východ – vpravo je střed oblouku
    for (const p of samples) {
      const toCenter = (100 - p.x) * p.nx + (100 - p.z) * p.nz;
      expect(toCenter).toBeGreaterThan(0);
    }
  });

  it('palisáda: kůly ≈ 4 na metr od konce po konec, žádný na spojnici konců', () => {
    const f = openFort('palisade');
    const line = insetLine(f, 0.75, 1 / STAKES_PER_M);
    expect(line[line.length - 1]!.end).toBe(true);
    const { stakes } = palisadeLayout(f, () => 0);
    expect(stakes.length).toBe(line.length);
    expect(stakes.length / total(f)).toBeCloseTo(STAKES_PER_M, 0);
    // kůl stojí na obou koncích čáry a žádný neleží na tětivě mezi nimi
    expect(Math.hypot(stakes[0]!.x - ARC[0]![0], stakes[0]!.z - ARC[0]![1])).toBeLessThan(1.5);
    const end = stakes[stakes.length - 1]!;
    expect(Math.hypot(end.x - ARC[8]![0], end.z - ARC[8]![1])).toBeLessThan(1.5);
    expect(Math.min(...stakes.map(fromChord))).toBeGreaterThan(35);
  });

  it('plot: větve jen mezi sousedními kůly – poslední kůl se s prvním nespojí', () => {
    const f = openFort('fence');
    const stage = fortFenceStage(f, () => 0);
    expect(stage.posts.length).toBeGreaterThan(20);
    expect(stage.rails.length).toBeGreaterThan(0);
    for (const rail of stage.rails) {
      expect(Math.hypot(rail.bx - rail.ax, rail.bz - rail.az)).toBeLessThan(5);
      expect(Math.abs(rail.a - rail.b)).toBe(1);
    }
  });

  it('ochoz: fošny nepřesahují za konec čáry', () => {
    const f = openFort('walkway');
    const planks = walkwayLayout(f, () => 0).filter((i) => i.part === 'walk-plank');
    expect(planks.length).toBeGreaterThan(10);
    expect(Math.min(...planks.map(fromChord))).toBeGreaterThan(30);
  });

  it('val: na koncích se sveze k zemi, síť ani příkop nevedou přes spojnici konců', () => {
    const f = openFort('rampart');
    const looks = rampartLooks(f);
    const length = total(f);
    expect(rampartAt(f, looks, 0).height).toBe(0);
    expect(rampartAt(f, looks, length - 1e-6).height).toBeCloseTo(0, 3);
    expect(rampartAt(f, looks, length / 2).height).toBeGreaterThan(0.9);
    const mesh = rampartMeshData(f, () => 0);
    const cols = RAMPART_COLUMNS.length;
    const rings = mesh.earth.positions.length / 3 / cols;
    for (const data of [mesh.earth, mesh.grass]) {
      for (let i = 0; i < data.indices.length; i += 3) {
        const ring = [0, 1, 2].map((k) => Math.floor(data.indices[i + k]! / cols));
        // trojúhelník spojuje jen sousední průřezy – nikdy poslední s prvním
        expect(Math.max(...ring) - Math.min(...ring)).toBeLessThanOrEqual(1);
      }
    }
    expect(rings).toBeGreaterThan(10);
    const cuts = ditchCuts(f);
    expect(cuts.length).toBeGreaterThan(0);
    for (const c of cuts) {
      expect(fromChord({ x: (c.ax + c.bx) / 2, z: (c.az + c.bz) / 2 })).toBeGreaterThan(30);
    }
  });

  it('brána uprostřed čáry stojí na čáře; brána v prvním dílu se neobalí přes konec', () => {
    const f = openFort('palisade', 0);
    const gate = f.gates[0]!;
    const parts = fortGateInstances(f);
    expect(parts.length).toBeGreaterThan(0);
    for (const p of parts) expect(Math.hypot(p.x - gate.x, p.z - gate.z)).toBeLessThan(6);
    // kůly palisády vynechají jen bránu – na druhém konci čáry stojí dál
    const { stakes } = palisadeLayout(f, () => 0);
    const end = stakes[stakes.length - 1]!;
    expect(Math.hypot(end.x - ARC[8]![0], end.z - ARC[8]![1])).toBeLessThan(1.5);
  });

  it('zvýraznění: celá čára je jeden pás, úsek před první branou má klíč −1', () => {
    const f = openFort('palisade', 0);
    const whole = fortBandRings(f, 0, total(f));
    expect(whole).toHaveLength(1);
    expect(whole[0]![0]).toEqual(whole[0]![whole[0]!.length - 1]);
    expect(Math.min(...whole[0]!.map(([x, z]) => fromChord({ x, z })))).toBeGreaterThan(30);
    // úsek před branou (kus dílu 0) a úsek za ní až po konec čáry
    const lead = fortSectionRings(f, -1);
    const rest = fortSectionRings(f, 0);
    expect(lead).toHaveLength(1);
    expect(rest).toHaveLength(1);
    const span = (ring: (readonly [number, number])[]): number =>
      Math.max(...ring.map(([x]) => x)) - Math.min(...ring.map(([x]) => x));
    expect(span(lead[0]!)).toBeLessThan(span(rest[0]!));
  });
});
