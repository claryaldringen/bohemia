import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../../calendar';
import { packObstacles } from '../../../../landscape';
import { foundVillage } from '../../../core/actions';
import { DEMOLITION } from '../../../rules/rules-buildings';
import { FORTIFICATIONS } from '../../../rules/rules-fortifications';
import { decideFortRebuilds } from '../../decay';
import { segmentIsGap } from '../../defense';
import { squarePoints } from '../../convert';
import { sectionOf } from '../../sections';
import {
  addGateToFortification,
  dropFortificationWork,
  finishFortification,
  FORT_BUSY,
  outlineOf,
  startFortification,
  startSectionDemolition,
  villageFortifications,
} from '../fortifications';
import { fortSegments } from '../../segments';
import {
  FORT_GATE_BREACHED,
  FORT_RAMPART_NO_BREACH,
  FORT_SECTION_BREACHED,
  gateBreach,
  sectionBreach,
  startGateBreach,
  startSectionBreach,
} from '../fortification-breach';
import type { Construction, FortKind, Fortification, VillageState } from '../../../types';
import { woodLogs } from '../../../forest/wood';
import { block, makeLandscape } from '../../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../../__tests__/village-fixtures';

// Zapálit úsek a bránu opevnění (demolition.md – Rozebrat a Zapálit; plán 2026-12-12-dismantle-burn,
// Úloha 5): vesničané díly prolomí nejrychlejším postupem útočníka – průlom jako z boje, klády
// žádné. Krajina 16 × 16 políček po 15 m, hotové opevnění bez simulace stavby.

const DAY = dayIndexOf({ year: 600, month: 3, day: 15 });
const EMPTY = packObstacles([], 16, 15);
const FAR = { x: -90, z: -90, rotation: 0 };
const landscape = makeLandscape();
const AREA = block(8, 8, 4, 4);
const A = FORTIFICATIONS.assault;
/** Člověkodny postupu se 4 muži: hodiny postupu × 4 muži / hodiny člověkodne. */
const manDays = (hours: number): number => (hours * A.maxMen) / DEMOLITION.hoursPerManDay;

function built(kind: FortKind, logs = 1200): VillageState {
  const s = withBuiltFirstDwelling(foundVillage({ seed: 5, day: DAY, dwellingPosition: FAR }));
  s.woodLogs = logs;
  const result = startFortification(s, DAY, landscape, EMPTY, {
    points: squarePoints(AREA, null, landscape, kind === 'fence' ? 'palisade' : kind)!,
    kind,
  });
  if (!result.ok) throw new Error(result.reason);
  const next = result.state;
  next.woodLogs = logs;
  next.constructions = next.constructions.filter((c) => c.kind !== 'fortification');
  for (const seg of villageFortifications(next)[0]!.segments) {
    seg.builtDay = DAY;
    seg.state = 1;
  }
  next.lastDay = DAY;
  return next;
}

const fortOf = (s: VillageState): Fortification => villageFortifications(s)[0]!;
const work = (s: VillageState): Construction | undefined =>
  s.constructions.find((c) => c.kind === 'fortification');

function withGate(s: VillageState, segment: number): VillageState {
  const shape = fortSegments(outlineOf(landscape, fortOf(s))!)[segment]!;
  const r = addGateToFortification(s, landscape, fortOf(s).id, {
    x: shape.mid[0],
    z: shape.mid[1],
  });
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** Opevnění se 3 branami – 3 úseky. */
function threeSections(kind: FortKind): VillageState {
  let s = built(kind);
  const n = fortOf(s).segments.length;
  const first = fortOf(s).gates[0]!.segment;
  s = withGate(s, (first + Math.floor(n / 3)) % n);
  s = withGate(s, (first + Math.floor((2 * n) / 3)) % n);
  return s;
}

function finish(s: VillageState): ReturnType<typeof finishFortification> {
  const c = work(s)!;
  c.done = c.cost;
  const event = finishFortification(s, c, DAY + 10);
  s.constructions = s.constructions.filter((x) => x !== c);
  return event;
}

describe('Zapálit úsek', () => {
  it('palisáda – díly úseku bez brány prolomí ohněm, cena podle nejrychlejšího postupu, klády 0', () => {
    const s = threeSections('palisade');
    const fort = fortOf(s);
    const gateSeg = fort.gates[1]!.segment;
    const section = sectionOf(fort, gateSeg + 1)!;
    const parts = section.segments.filter((i) => i !== section.gateSegment);
    // palisáda bez valu: oheň (otepi 16 čh / 4 muži + 8 h hoření) je rychlejší než sekat i kopat
    const perPart = manDays(A.burn.palisade.fuelManHours / A.maxMen + A.burn.palisade.burnHours);
    const input = { fortificationId: fort.id, segment: gateSeg + 1 };
    const preview = sectionBreach(s, DAY, input);
    expect('laborManDays' in preview && preview.laborManDays).toBeCloseTo(
      perPart * parts.length,
      9,
    );

    const r = startSectionBreach(s, DAY, landscape, input);
    if (!r.ok) throw new Error(r.reason);
    const c = work(r.state)!;
    expect(c).toMatchObject({ fortWork: 'demolish', fortBreach: true });
    expect(c.fortLogsAt).toBeUndefined();
    expect(c.fortSegments!.map((w) => w.index)).toEqual(parts);
    for (const w of c.fortSegments!) {
      expect(w.cost).toBeCloseTo(perPart, 9);
      expect(w).toMatchObject({ burned: true });
      expect(w.logs).toBeUndefined();
    }

    const before = woodLogs(r.state);
    const event = finish(r.state);
    expect(event).toMatchObject({ kind: 'fortification-demolished', logs: 0, how: 'breached' });
    expect(woodLogs(r.state)).toBe(before);
    const after = fortOf(r.state);
    for (const seg of after.segments) {
      if (parts.includes(seg.index)) {
        expect(seg).toMatchObject({ breachedDay: DAY + 10, burnedDay: DAY + 10, state: 0 });
        expect(seg.demolishedDay).toBeUndefined();
        expect(segmentIsGap(after, seg, DAY + 11)).toBe(true);
      } else expect(seg.breachedDay).toBeUndefined();
    }
    // díl s branou a brány stojí dál
    expect(after.gates).toHaveLength(3);
    expect(sectionBreach(r.state, DAY + 11, input)).toEqual({ reason: FORT_SECTION_BREACHED });
  });

  it('prolomený úsek obyvatelé přestaví jako průlom z boje', () => {
    const s = threeSections('palisade');
    const fort = fortOf(s);
    const gateSeg = fort.gates[1]!.segment;
    const r = startSectionBreach(s, DAY, landscape, {
      fortificationId: fort.id,
      segment: gateSeg + 1,
    });
    if (!r.ok) throw new Error(r.reason);
    finish(r.state);
    const breached = new Set(
      fortOf(r.state)
        .segments.filter((x) => x.breachedDay !== undefined)
        .map((x) => x.index),
    );
    const started = decideFortRebuilds(r.state, DAY + 11, landscape, EMPTY);
    expect(started).toHaveLength(1);
    expect(started[0]!.fortSegments!.some((w) => breached.has(w.index))).toBe(true);
  });

  it('plot – přesekat (2 čh na díl), průlom bez ohně', () => {
    const s = threeSections('fence');
    const fort = fortOf(s);
    const gateSeg = fort.gates[1]!.segment;
    const r = startSectionBreach(s, DAY, landscape, {
      fortificationId: fort.id,
      segment: gateSeg + 1,
    });
    if (!r.ok) throw new Error(r.reason);
    const works = work(r.state)!.fortSegments!;
    for (const w of works) {
      expect(w.cost).toBeCloseTo(manDays(A.manHours.cutFence / A.maxMen), 9);
      expect(w.burned).toBeUndefined();
    }
    finish(r.state);
    const seg = fortOf(r.state).segments[works[0]!.index]!;
    expect(seg.breachedDay).toBe(DAY + 10);
    expect(seg.burnedDay).toBeUndefined();
  });

  it('val bez nástavby prolomit nejde, na opevnění se staví – nejde', () => {
    const rampart = built('rampart');
    const input = { fortificationId: fortOf(rampart).id, segment: 1 };
    expect(sectionBreach(rampart, DAY, input)).toEqual({ reason: FORT_RAMPART_NO_BREACH });
    expect(startSectionBreach(rampart, DAY, landscape, input)).toEqual({
      ok: false,
      reason: FORT_RAMPART_NO_BREACH,
    });

    const s = threeSections('palisade');
    const fort = fortOf(s);
    const gateSeg = fort.gates[1]!.segment;
    const busy = startSectionDemolition(s, DAY, landscape, {
      fortificationId: fort.id,
      segment: gateSeg + 1,
    });
    if (!busy.ok) throw new Error(busy.reason);
    expect(
      sectionBreach(busy.state, DAY, { fortificationId: fort.id, segment: gateSeg + 1 }),
    ).toEqual({ reason: FORT_BUSY });
  });

  it('zrušené Zapálit – prolomené díly zůstanou prolomené, klády žádné', () => {
    const s = threeSections('palisade');
    const fort = fortOf(s);
    const gateSeg = fort.gates[1]!.segment;
    const r = startSectionBreach(s, DAY, landscape, {
      fortificationId: fort.id,
      segment: gateSeg + 1,
    });
    if (!r.ok) throw new Error(r.reason);
    const c = work(r.state)!;
    c.done = c.fortSegments![0]!.cost;
    const before = woodLogs(r.state);
    dropFortificationWork(r.state, c);
    expect(woodLogs(r.state)).toBe(before);
    const breached = fortOf(r.state).segments.filter((x) => x.breachedDay !== undefined);
    expect(breached.length).toBeLessThanOrEqual(1);
  });
});

describe('Zapálit bránu', () => {
  it('brána v palisádě – přesekat (12 čh), díl brány prolomený, brána nezbořená', () => {
    const s = built('palisade');
    const fort = fortOf(s);
    const gate = fort.gates[0]!;
    const input = { fortificationId: fort.id, segment: gate.segment };
    // sekat bránu (12 čh / 4 muži = 3 h) je rychlejší než vypálit (8 / 4 + 4 h)
    const cost = manDays(A.manHours.cutGate.palisade / A.maxMen);
    expect(gateBreach(s, DAY, input)).toEqual({ laborManDays: cost });
    const r = startGateBreach(s, DAY, input);
    if (!r.ok) throw new Error(r.reason);
    const c = work(r.state)!;
    expect(c).toMatchObject({
      fortWork: 'demolish',
      fortBreach: true,
      fortGate: { segment: gate.segment, level: 'demolish' },
      cost,
    });
    expect(c.fortLogsAt).toBeUndefined();
    const before = woodLogs(r.state);
    const event = finish(r.state);
    expect(event).toMatchObject({
      kind: 'fortification-demolished',
      logs: 0,
      gate: true,
      how: 'breached',
    });
    expect(woodLogs(r.state)).toBe(before);
    const after = fortOf(r.state);
    expect(after.segments[gate.segment]).toMatchObject({ breachedDay: DAY + 10, state: 0 });
    expect(after.gates.find((g) => g.segment === gate.segment)!.demolishedDay).toBeUndefined();
    expect(gateBreach(r.state, DAY + 11, input)).toEqual({ reason: FORT_GATE_BREACHED });
  });

  it('brána v holém valu – prolomit nejde', () => {
    const s = built('rampart');
    const fort = fortOf(s);
    const gate = fort.gates[0]!;
    expect(gateBreach(s, DAY, { fortificationId: fort.id, segment: gate.segment })).toEqual({
      reason: FORT_RAMPART_NO_BREACH,
    });
  });
});
