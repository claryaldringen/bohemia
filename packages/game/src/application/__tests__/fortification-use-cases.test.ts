import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import {
  FORT_BUSY,
  FORT_GATE_OFF,
  FORT_NOT_FENCE,
  FORT_SECTION_BREACHED,
  fortSections,
  squarePoints,
} from '../../domain/village';
import { withBuiltFirstDwelling } from '../../domain/village/__tests__/village-fixtures';
import { block, makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { addFortificationGate } from '../add-fortification-gate';
import { demolishFortificationSection } from '../demolish-fortification-section';
import { demolishFortificationGate } from '../fortification-gate-use';
import { foundVillageForSettlement } from '../found-village';
import { placeFortification } from '../place-fortification';
import { upgradeFortification } from '../upgrade-fortification';
import { InMemoryVillages } from './in-memory-villages';

// Opevnění – use-casy nad uloženou vsí (repozitář v paměti): stavba, vylepšení a brána.

const TODAY = dayIndexOf({ year: 503, month: 4, day: 12 });
const landscape = makeLandscape();

async function settled(): Promise<{ villages: InMemoryVillages; villageId: string }> {
  const villages = new InMemoryVillages();
  const founded = await foundVillageForSettlement(
    { villages, seeds: { nextSeed: () => 4242 } },
    {
      settlementId: 'settlement-1',
      landscape,
      today: TODAY,
      name: 'Libice',
      dwelling: { x: -50, z: -50, rotation: 0 },
    },
  );
  if (!founded.ok) throw new Error(founded.reason);
  const villageId = founded.village.id;
  villages.edit(villageId, (state) => {
    Object.assign(state, withBuiltFirstDwelling(state));
    state.woodLogs = 900;
  });
  return { villages, villageId };
}

describe('opevnění – use-casy', () => {
  it('placeFortification uloží opevnění se stavbou po úsecích', async () => {
    const { villages, villageId } = await settled();
    const placed = await placeFortification(
      { villages },
      {
        villageId,
        landscape,
        today: TODAY + 1,
        points: squarePoints(block(9, 9, 4, 4), null, landscape, 'palisade')!,
        kind: 'palisade',
      },
    );
    if (!placed.ok) throw new Error(placed.reason);
    const state = placed.village.state;
    expect(state.fortifications).toHaveLength(1);
    const c = state.constructions.find((x) => x.kind === 'fortification');
    expect(c?.fortWork).toBe('build');
    expect(c?.fortSegments).toHaveLength(16);
  });

  it('upgradeFortification odmítne vylepšit val, addFortificationGate klik mimo obvod', async () => {
    const { villages, villageId } = await settled();
    const placed = await placeFortification(
      { villages },
      {
        villageId,
        landscape,
        today: TODAY + 1,
        points: squarePoints(block(9, 9, 4, 4), null, landscape, 'rampart')!,
        kind: 'rampart',
      },
    );
    if (!placed.ok) throw new Error(placed.reason);
    const fortificationId = placed.village.state.fortifications![0]!.id;
    const base = { villageId, landscape, today: TODAY + 1, fortificationId };
    expect(await upgradeFortification({ villages }, { ...base, work: 'upgrade' })).toEqual({
      ok: false,
      reason: FORT_NOT_FENCE,
    });
    expect(
      await addFortificationGate({ villages }, { ...base, position: { x: 45, z: 45 } }),
    ).toEqual({ ok: false, reason: FORT_GATE_OFF });
    // klik na severní okraj plochy (z = 75 m) přidá bránu
    const gate = await addFortificationGate({ villages }, { ...base, position: { x: 52, z: 75 } });
    if (!gate.ok) throw new Error(gate.reason);
    expect(gate.village.state.fortifications![0]!.gates.length).toBeGreaterThan(1);
  });

  it('demolishFortificationSection zboří úsek od okraje brány po okraj brány', async () => {
    const { villages, villageId } = await settled();
    const placed = await placeFortification(
      { villages },
      {
        villageId,
        landscape,
        today: TODAY + 1,
        points: squarePoints(block(9, 9, 4, 4), null, landscape, 'palisade')!,
        kind: 'palisade',
      },
    );
    if (!placed.ok) throw new Error(placed.reason);
    // hotová palisáda bez simulace stavby
    villages.edit(placed.village.id, (state) => {
      state.constructions = state.constructions.filter((c) => c.kind !== 'fortification');
      for (const seg of state.fortifications![0]!.segments) {
        seg.builtDay = TODAY;
        seg.state = 1;
      }
    });
    const fortificationId = placed.village.state.fortifications![0]!.id;
    const base = { villageId, landscape, today: TODAY + 1, fortificationId };
    const gate = await addFortificationGate({ villages }, { ...base, position: { x: 52, z: 75 } });
    if (!gate.ok) throw new Error(gate.reason);
    const sections = fortSections(gate.village.state.fortifications![0]!);
    expect(sections).toHaveLength(2);
    const section = sections[0]!;
    const segment = section.segments[1]!;
    const done = await demolishFortificationSection({ villages }, { ...base, segment });
    if (!done.ok) throw new Error(done.reason);
    const c = done.village.state.constructions.find((x) => x.kind === 'fortification');
    expect(c?.fortWork).toBe('demolish');
    // celé díly mezi branami a kusy dílů bran od okraje brány (přesně zvýrazněná hradba)
    const full = c?.fortSegments?.filter((w) => w.part === undefined).map((w) => w.index);
    expect(full).toEqual(section.segments.filter((i) => i !== section.gateSegment));
    expect(c?.fortSegments?.some((w) => w.part !== undefined)).toBe(true);
    // dvojklik: druhý požadavek narazí na běžící zboření
    expect(await demolishFortificationSection({ villages }, { ...base, segment })).toEqual({
      ok: false,
      reason: FORT_BUSY,
    });
  });

  it('Zapálit úsek a bránu (destroy) – vesničané je prolomí, klády žádné', async () => {
    const { villages, villageId } = await settled();
    const placed = await placeFortification(
      { villages },
      {
        villageId,
        landscape,
        today: TODAY + 1,
        points: squarePoints(block(9, 9, 4, 4), null, landscape, 'palisade')!,
        kind: 'palisade',
      },
    );
    if (!placed.ok) throw new Error(placed.reason);
    villages.edit(placed.village.id, (state) => {
      state.constructions = state.constructions.filter((c) => c.kind !== 'fortification');
      for (const seg of state.fortifications![0]!.segments) {
        seg.builtDay = TODAY;
        seg.state = 1;
      }
    });
    const fort = placed.village.state.fortifications![0]!;
    const base = { villageId, landscape, today: TODAY + 1, fortificationId: fort.id };
    const gateSegment = fort.gates[0]!.segment;
    const segment = (gateSegment + 1) % fort.segments.length;
    const burnt = await demolishFortificationSection(
      { villages },
      { ...base, segment, destroy: true },
    );
    if (!burnt.ok) throw new Error(burnt.reason);
    const c = burnt.village.state.constructions.find((x) => x.kind === 'fortification')!;
    expect(c).toMatchObject({ fortWork: 'demolish', fortBreach: true });
    expect(c.fortLogsAt).toBeUndefined();
    expect(c.fortSegments!.every((w) => w.logs === undefined)).toBe(true);
    expect(c.fortSegments!.some((w) => w.index === gateSegment)).toBe(false);
    // brána je vlastní cíl – smí se zapálit současně s úsekem
    const gate = await demolishFortificationGate(
      { villages },
      { ...base, segment: gateSegment, destroy: true },
    );
    if (!gate.ok) throw new Error(gate.reason);
    const g = gate.village.state.constructions.find((x) => x.fortGate?.segment === gateSegment);
    expect(g).toMatchObject({ fortBreach: true, fortGate: { level: 'demolish' } });
    // prolomený úsek podruhé zapálit nejde
    villages.edit(villageId, (state) => {
      state.constructions = [];
      for (const s of state.fortifications![0]!.segments) {
        if (s.index !== gateSegment) {
          s.breachedDay = TODAY;
          s.state = 0;
        }
      }
    });
    expect(
      await demolishFortificationSection({ villages }, { ...base, segment, destroy: true }),
    ).toEqual({ ok: false, reason: FORT_SECTION_BREACHED });
  });

  it('upgradeFortification s cílovou hradbou vylepší úsek, druhý úsek se smí bourat současně', async () => {
    const { villages, villageId } = await settled();
    const placed = await placeFortification(
      { villages },
      {
        villageId,
        landscape,
        today: TODAY + 1,
        // mírné rohy – ochoz chce ohyb aspoň 4 m
        points: squarePoints(block(9, 9, 4, 4), null, landscape, 'chamber')!,
        kind: 'palisade',
      },
    );
    if (!placed.ok) throw new Error(placed.reason);
    villages.edit(placed.village.id, (state) => {
      state.constructions = state.constructions.filter((c) => c.kind !== 'fortification');
      for (const seg of state.fortifications![0]!.segments) {
        seg.builtDay = TODAY;
        seg.state = 1;
      }
      state.woodLogs = 900;
    });
    const fortificationId = placed.village.state.fortifications![0]!.id;
    const base = { villageId, landscape, today: TODAY + 1, fortificationId };
    const gate = await addFortificationGate({ villages }, { ...base, position: { x: 52, z: 75 } });
    if (!gate.ok) throw new Error(gate.reason);
    const [first, second] = fortSections(gate.village.state.fortifications![0]!);
    const up = await upgradeFortification(
      { villages },
      { ...base, work: 'upgrade', target: 'walkway', segment: first!.segments[1]! },
    );
    if (!up.ok) throw new Error(up.reason);
    const down = await demolishFortificationSection(
      { villages },
      { ...base, segment: second!.segments[1]! },
    );
    if (!down.ok) throw new Error(down.reason);
    const works = down.village.state.constructions.filter((c) => c.kind === 'fortification');
    expect(works.map((c) => [c.fortWork, c.fortTarget])).toEqual([
      ['upgrade', 'walkway'],
      ['demolish', undefined],
    ]);
  });
});
