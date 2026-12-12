import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../../calendar';
import { packObstacles } from '../../../../landscape';
import { foundVillage } from '../../../core/actions';
import { NOTHING_TO_DISMANTLE } from '../../../buildings/demolition';
import { DEMOLITION } from '../../../rules/rules-buildings';
import { FORTIFICATIONS } from '../../../rules/rules-fortifications';
import { decideFortRebuilds } from '../../decay';
import { squarePoints } from '../../convert';
import { fortSegments } from '../../segments';
import { sectionPieces } from '../../section-spans';
import {
  addGateToFortification,
  finishFortification,
  outlineOf,
  sectionDemolition,
  startFortification,
  startSectionDemolition,
  villageFortifications,
} from '../fortifications';
import { gateDemolition, startGateDemolition } from '../fortification-gate-use';
import type { Construction, FortKind, Fortification, VillageState } from '../../../types';
import { woodLogs } from '../../../forest/wood';
import { block, makeLandscape } from '../../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../../__tests__/village-fixtures';

// Zapálit úsek a bránu opevnění (demolition.md – Rozebrat a Zapálit; Martin 12. 12. 2026: hradby
// zapálit nejdou – „zničí stavbu nejrychlejším způsobem a materiál se nevrací“): konec jako
// Rozebrat, klády žádné, práce dílu = menší z práce Rozebrat a nejrychlejšího postupu útočníka
// zevnitř (bez zasypání příkopu). Nic se samo nepřestaví.

const DAY = dayIndexOf({ year: 600, month: 3, day: 15 });
const EMPTY = packObstacles([], 16, 15);
const FAR = { x: -90, z: -90, rotation: 0 };
const landscape = makeLandscape();
const AREA = block(8, 8, 4, 4);
const A = FORTIFICATIONS.assault;
/** Člověkodny postupu se 4 muži: hodiny × 4 muži / hodiny člověkodne. */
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
const lengths = (s: VillageState): number[] =>
  fortSegments(outlineOf(landscape, fortOf(s))!).map((x) => x.lengthM);

function withGate(s: VillageState, segment: number): VillageState {
  const shape = fortSegments(outlineOf(landscape, fortOf(s))!)[segment]!;
  const r = addGateToFortification(s, landscape, fortOf(s).id, {
    x: shape.mid[0],
    z: shape.mid[1],
  });
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

function finish(s: VillageState): ReturnType<typeof finishFortification> {
  const c = work(s)!;
  c.done = c.cost;
  const event = finishFortification(s, c, DAY + 10);
  s.constructions = s.constructions.filter((x) => x !== c);
  return event;
}

describe('Zapálit úsek', () => {
  it('palisáda – díly pryč jako po Rozebrat, klády 0, práce menší z Rozebrat a vypálení', () => {
    let s = built('palisade');
    const n = fortOf(s).segments.length;
    s = withGate(s, (fortOf(s).gates[0]!.segment + Math.floor(n / 2)) % n);
    const fort = fortOf(s);
    const gateSeg = fort.gates[1]!.segment;
    const input = { fortificationId: fort.id, segment: gateSeg + 1 };
    const pieces = sectionPieces(lengths(s), fort.gates, gateSeg);
    const per = FORTIFICATIONS.costPer100M.palisade;
    // palisáda bez valu: vypálit (otepi 16 čh / 4 muži + 8 h hoření) – 12 h se 4 muži
    const fire = manDays(A.burn.palisade.fuelManHours / A.maxMen + A.burn.palisade.burnHours);
    const expected = pieces.map((x) =>
      Math.min(DEMOLITION.laborShare * per.laborManDays * (x.lengthM / 100), fire),
    );
    const dismantle = sectionDemolition(s, landscape, input);
    const preview = sectionDemolition(s, landscape, { ...input, destroy: true });
    expect(preview).toMatchObject({ work: 'demolish', logs: 0 });
    const total = expected.reduce((a, b) => a + b, 0);
    expect('laborManDays' in preview && preview.laborManDays).toBeCloseTo(total, 9);
    expect('laborManDays' in dismantle && dismantle.laborManDays).toBeGreaterThanOrEqual(total);

    const r = startSectionDemolition(s, DAY, landscape, { ...input, destroy: true });
    if (!r.ok) throw new Error(r.reason);
    const c = work(r.state)!;
    expect(c).toMatchObject({ fortWork: 'demolish', fortDestroy: true });
    expect(c.fortLogsAt).toBeUndefined();
    c.fortSegments!.forEach((w, k) => {
      expect(w.cost).toBeCloseTo(expected[k]!, 9);
      expect(w.logs).toBeUndefined();
    });
    const before = woodLogs(r.state);
    expect(finish(r.state)).toMatchObject({
      kind: 'fortification-demolished',
      logs: 0,
      how: 'destroyed',
    });
    expect(woodLogs(r.state)).toBe(before);
    const after = fortOf(r.state);
    const full = pieces.filter((x) => x.part === undefined).map((x) => x.index);
    for (const i of full) {
      expect(after.segments[i]).toMatchObject({ demolishedDay: DAY + 10, state: 0 });
      expect(after.segments[i]!.breachedDay).toBeUndefined();
    }
    // nic se samo nepřestaví – zbořený díl obyvatelé nestaví
    const started = decideFortRebuilds(r.state, DAY + 11, landscape, EMPTY);
    for (const w of started.flatMap((x) => x.fortSegments ?? [])) {
      expect(full.includes(w.index)).toBe(false);
    }
  });

  it('val s plotem – Zapálit jen nástavbu (přesekat 2 čh na díl), holý val pak srovnat', () => {
    const s = built('rampart');
    const fort = fortOf(s);
    fort.top = 'fence';
    for (const seg of fort.segments) seg.topBuiltDay = DAY;
    const input = { fortificationId: fort.id, segment: (fort.gates[0]!.segment + 2) % 8 };
    const r = startSectionDemolition(s, DAY, landscape, { ...input, destroy: true });
    if (!r.ok) throw new Error(r.reason);
    const c = work(r.state)!;
    expect(c.fortWork).toBe('demolish');
    for (const w of c.fortSegments!) {
      expect(w.cost).toBeLessThanOrEqual(manDays(A.manHours.cutFence / A.maxMen) + 1e-9);
    }
  });

  it('holý val – Rozebrat nejde, Zapálit srovná za práci Rozebrat valu', () => {
    const s = built('rampart');
    const input = { fortificationId: fortOf(s).id, segment: 1 };
    expect(sectionDemolition(s, landscape, input)).toEqual({ reason: NOTHING_TO_DISMANTLE });
    const burn = sectionDemolition(s, landscape, { ...input, destroy: true });
    expect(burn).toMatchObject({ work: 'level', logs: 0 });
    expect('laborManDays' in burn && burn.laborManDays).toBeGreaterThan(0);
  });
});

describe('Zapálit bránu', () => {
  it('brána palisády – přesekat (12 čh), brána zmizí jako po Rozebrat, klády 0', () => {
    const s = built('palisade');
    const fort = fortOf(s);
    const gate = fort.gates[0]!;
    const input = { fortificationId: fort.id, segment: gate.segment, destroy: true as const };
    const dismantle = gateDemolition(s, { fortificationId: fort.id, segment: gate.segment });
    const cut = manDays(A.manHours.cutGate.palisade / A.maxMen);
    const cost = Math.min('laborManDays' in dismantle ? dismantle.laborManDays : 0, cut);
    expect(gateDemolition(s, input)).toEqual({ laborManDays: cost, logs: 0 });
    const r = startGateDemolition(s, DAY, input);
    if (!r.ok) throw new Error(r.reason);
    expect(work(r.state)).toMatchObject({ fortDestroy: true, cost });
    expect(work(r.state)!.fortLogsAt).toBeUndefined();
    const before = woodLogs(r.state);
    expect(finish(r.state)).toMatchObject({ gate: true, logs: 0, how: 'destroyed' });
    expect(woodLogs(r.state)).toBe(before);
    expect(fortOf(r.state).gates[0]!.demolishedDay).toBe(DAY + 10);
  });

  it('brána plotu – přesekat nic nestojí, zmizí hned bez stavby', () => {
    const s = built('fence');
    const fort = fortOf(s);
    const gate = fort.gates[0]!;
    const input = { fortificationId: fort.id, segment: gate.segment, destroy: true as const };
    expect(gateDemolition(s, input)).toEqual({ laborManDays: 0, logs: 0 });
    const r = startGateDemolition(s, DAY, input);
    if (!r.ok) throw new Error(r.reason);
    expect(work(r.state)).toBeUndefined();
    expect(fortOf(r.state).gates[0]!.demolishedDay).toBe(DAY);
    expect(r.state.chronicle.at(-1)).toMatchObject({
      kind: 'fortification-demolished',
      gate: true,
      how: 'destroyed',
    });
  });

  it('brána v holém valu – Rozebrat nejde, Zapálit za práci Rozebrat', () => {
    const s = built('rampart');
    const fort = fortOf(s);
    const input = { fortificationId: fort.id, segment: fort.gates[0]!.segment };
    expect(gateDemolition(s, input)).toEqual({ reason: NOTHING_TO_DISMANTLE });
    const burn = gateDemolition(s, { ...input, destroy: true });
    expect(burn).toMatchObject({ logs: 0 });
    expect('laborManDays' in burn && burn.laborManDays).toBeGreaterThan(0);
  });
});
