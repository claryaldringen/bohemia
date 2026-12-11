import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { horse, horseVillage } from '../../village/__tests__/horse-fixtures';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type {
  AttackedStructureRef,
  Dwelling,
  Fortification,
  Person,
  VillageState,
} from '../../village/types';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { journeyWrecks, seenWithWrecks } from '../journey-site';
import { objectiveOf } from '../journey-structure';
import type { JourneyIntent, JourneyState, StructureTarget } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import type { SeenCell } from '../seen';
import { msOfTick } from '../ticks';
import { palisade } from './battle-fixtures';
import { flat, LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Útok skupiny na dřevěnou stavbu – boj s cílem a konec (plán 2026-12-10-wooden-fire – Úloha 5;
// groups.md – Útok na dřevěné stavby, Rozhodnutí plánu 2, 7 a 8): skupina jede nájezd na ves stavby,
// hloučky nesou cíl, po pádu cíle skupina z boje odejde a stojí, boj bez skupin skončí ústupem.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const TARGET_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
const HOUSE: Dwelling = {
  id: 7,
  type: 'polozemnice',
  builtDay: SUMMER - 400,
  condition: 1,
  position: { x: 0, z: 0, rotation: 0 },
};

/** Kněžice s palisádou `fort` (jen v ní dům 7 s muži) a ohradou `pen` volně na louce. */
function knezice(fort: Fortification | null, penAt: { x: number; z: number } | null): VillageState {
  const people: Person[] = [
    ...[1, 3, 4].map((id) => kin({ id, age: 30, sex: 'male', home: 7 }, SUMMER)),
    kin({ id: 2, age: 28, sex: 'female', home: 7 }, SUMMER),
  ];
  const v = village(people, [structuredClone(HOUSE)], {
    lastDay: SUMMER,
    storesKg: 500,
    grainPits: [],
    ...(fort ? { fortifications: [fort] } : {}),
  });
  if (penAt) {
    const base = horseVillage([horse(1, 5)], 1).pens![0]!;
    v.pens = [{ ...base, x: penAt.x, z: penAt.z }];
  }
  return v;
}

/** Svět: Lhota s muži 1–`n`, Kněžice podle `target`. */
function worldOf(target: VillageState, n: number): CampaignWorld {
  const people = Array.from({ length: n }, (_, i) =>
    kin({ id: i + 1, age: 30, sex: 'male' }, SUMMER),
  );
  const lhota = village(people, undefined, { lastDay: SUMMER });
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET_MAP : MEADOW),
    villageAt: (id) => (id === 'lhota' ? lhota : id === 'knezice' ? target : null),
    villageGone: (id) => id !== 'lhota' && id !== 'knezice',
    grids: new MarchGridMemo(),
  };
}

const section: AttackedStructureRef = { structure: 'section', fortificationId: 1, segment: 0 };

function targetOf(ref: AttackedStructureRef, pos: { x: number; z: number }): StructureTarget {
  return {
    kind: 'structure',
    villageId: 'knezice',
    name: 'Kněžice',
    houseId: 'h2',
    cell: CELL,
    ref,
    pos,
  };
}

/** Výprava `j1` s `n` muži Lhoty ≈ 150 m od středu, skupina 0 má Útok `t`. */
function journey(n: number, t: StructureTarget, from = { x: -180, z: -40 }): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: Array.from({ length: n }, (_, i) => ({
        ref: { villageId: 'lhota', personId: i + 1 },
        lord: i === 0,
        strength: 1,
        fight: 50,
        foodKg: 5,
        bornDay: SUMMER - 30 * 365,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  for (const g of s.groups) {
    g.cell = { ...CELL };
    g.pos = { ...from };
    g.goal = null;
    g.arrived = true;
  }
  s.parties[0]!.attack = structuredClone(t);
  return s;
}

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  attacks: number;
  /** Takt, kdy cíl padl (první `structure-destroyed`). */
  fellAt: number | null;
}

/** Po krocích `chunk` taktů, dokud nájezd neskončí (nejvýš `max` taktů). */
function runRaid(
  world: CampaignWorld,
  start: JourneyState,
  max: number,
  chunk = 1,
  intents: readonly JourneyIntent[] = [],
): Run {
  const run: Run = { state: start, events: [], attacks: 0, fellAt: null };
  const end = start.tick + max;
  while (run.state.tick < end && !journeyFinished(run.state)) {
    const step = stepJourney(run.state, Math.min(end, run.state.tick + chunk), intents, world);
    expect(step.waiting).toBeNull();
    run.events.push(...step.villageEvents);
    run.attacks += step.attacks?.length ?? 0;
    run.state = step.state;
    if (run.fellAt === null && run.events.some((e) => e.body.kind === 'structure-destroyed')) {
      run.fellAt = run.state.tick;
    }
    if (run.fellAt !== null && run.state.raids === undefined) break;
  }
  return run;
}

const kinds = (r: Run, kind: string): NewVillageEvent[] =>
  r.events.filter((e) => e.body.kind === kind);

describe('objectiveOf', () => {
  it('úsek – stojící díly, brána – její díl, ohrada – přístřešek; nestojí – null', () => {
    const fort = palisade(true);
    const v = knezice(fort, { x: 60, z: 0 });
    const gate = fort.gates[0]!;
    const t = (ref: AttackedStructureRef): StructureTarget => targetOf(ref, { x: 0, z: 0 });
    const wall = objectiveOf(t(section), v, SUMMER);
    expect(wall).toMatchObject({ kind: 'wall', fortificationId: 1 });
    expect(wall?.kind === 'wall' && wall.segments).not.toContain(gate.segment);
    expect(
      objectiveOf(t({ structure: 'gate', fortificationId: 1, segment: gate.segment }), v, SUMMER),
    ).toEqual({
      kind: 'gate',
      fortificationId: 1,
      segment: gate.segment,
    });
    const pen = v.pens![0]!;
    expect(objectiveOf(t({ structure: 'pen', id: pen.id }), v, SUMMER)).toEqual({
      kind: 'light',
      pos: { x: 60, z: 0 },
    });
    expect(objectiveOf(t({ structure: 'pen', id: 999 }), v, SUMMER)).toBeNull();
    v.sacredBuildings = [
      { id: 60, kind: 'shrine', position: { x: 40, z: 5, rotation: 0 }, builtDay: SUMMER - 99 },
    ];
    expect(objectiveOf(t({ structure: 'shrine', id: 60 }), v, SUMMER)).toEqual({
      kind: 'chop',
      id: 60,
      structure: 'shrine',
      pos: { x: 40, z: 5 },
    });
    expect(objectiveOf(t({ structure: 'idol', id: 60 }), v, SUMMER)).toBeNull();
    expect(
      objectiveOf(t({ structure: 'section', fortificationId: 9, segment: 0 }), v, SUMMER),
    ).toBeNull();
  });
});

describe('Útok na úsek', () => {
  const fort = palisade(false);
  const target = knezice(fort, null);

  it('otevře boj u vsi s cílem hloučků (válka jednou); po pádu úseku skupina odejde a stojí', () => {
    const world = worldOf(target, 8);
    const r = runRaid(world, journey(8, targetOf(section, { x: 0, z: -33 })), 20000);
    expect(r.attacks).toBe(1);
    expect(r.fellAt).not.toBeNull();
    // cíl padl: skupina stojí bez útoku, hloučky bez cíle, nájezd skončil ústupem
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(r.state.groups.every((g) => g.objective === undefined)).toBe(true);
    expect(r.state.raids).toBeUndefined();
    expect(r.state.phase).not.toBe('returning');
    // ves: jednou structure-destroyed, výsledek nájezdu a průlomy (díly úseku)
    expect(kinds(r, 'structure-destroyed')).toHaveLength(1);
    expect(kinds(r, 'raid-result')).toHaveLength(1);
    expect(kinds(r, 'fortification-breach').length).toBeGreaterThan(0);
    const destroyed = kinds(r, 'structure-destroyed')[0]!;
    expect(destroyed.villageId).toBe('knezice');
    expect(destroyed.body).toMatchObject({
      kind: 'structure-destroyed',
      journeyId: 'j1',
      ref: section,
    });
    // nic neplení ani neodvádí
    expect(r.state.herd).toBeUndefined();
  });

  it('hloučky mají v boji cíl úseku', () => {
    const world = worldOf(target, 8);
    const r = runRaid(world, journey(8, targetOf(section, { x: 0, z: -33 })), 400);
    const b = r.state.raids?.[0]?.battle;
    expect(b).toBeDefined();
    expect(
      b!.groups.filter((g) => g.side === 'attack').every((g) => g.objective?.kind === 'wall'),
    ).toBe(true);
  });

  it('vcelku = po kouscích 1 / 7 / 40 taktů (přes JSON): týž takt pádu i události', () => {
    const world = worldOf(target, 8);
    const start = journey(8, targetOf(section, { x: 0, z: -33 }));
    const one = runRaid(world, structuredClone(start), 20000, 1);
    for (const chunk of [7, 40]) {
      const r = runRaid(world, JSON.parse(JSON.stringify(start)) as JourneyState, 20000, chunk);
      expect(kinds(r, 'structure-destroyed')).toEqual(kinds(one, 'structure-destroyed'));
      expect(kinds(r, 'fortification-breach')).toEqual(kinds(one, 'fortification-breach'));
      expect(r.fellAt! - one.fellAt!).toBeLessThan(chunk);
    }
  });

  it('stavba zanikla dřív (opevnění zmizelo) – útok skončí bez události', () => {
    const world = worldOf(knezice(null, null), 8);
    const r = runRaid(world, journey(8, targetOf(section, { x: 0, z: -33 })), 200);
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(r.state.raids).toBeUndefined();
    expect(kinds(r, 'structure-destroyed')).toEqual([]);
    expect(r.attacks).toBe(0);
  });
});

describe('Útok na ohradu', () => {
  const at = { x: 60, z: 0 };
  const target = knezice(null, at);
  const pen = target.pens![0]!;
  const ref: AttackedStructureRef = { structure: 'pen', id: pen.id };

  it('muž zapálí přístřešek – structure-destroyed s burned, structureFires, skupina stojí', () => {
    const world = worldOf(target, 8);
    const r = runRaid(world, journey(8, targetOf(ref, at), { x: -100, z: 0 }), 20000);
    expect(r.fellAt).not.toBeNull();
    const [e] = kinds(r, 'structure-destroyed');
    expect(e!.body).toMatchObject({ kind: 'structure-destroyed', ref, burned: true });
    expect(r.state.structureFires).toEqual([
      { villageId: 'knezice', ref, litDay: expect.any(Number), at: { cell: CELL, pos: at } },
    ]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(r.state.raids).toBeUndefined();
    expect(kinds(r, 'raid-result')).toHaveLength(1);
  });
});

describe('Útok na modlu (Martin 10. 12. 2026: „Podetnout“)', () => {
  const at = { x: 60, z: 0 };
  const target = knezice(null, null);
  target.sacredBuildings = [
    { id: 60, kind: 'idol', position: { x: at.x, z: at.z, rotation: 0 }, builtDay: SUMMER - 99 },
  ];
  const ref: AttackedStructureRef = { structure: 'idol', id: 60 };

  it('muži modlu podetnou: structure-destroyed bez burned, bez structureFires, `felled`, skupina stojí', () => {
    const r = runRaid(worldOf(target, 8), journey(8, targetOf(ref, at), { x: -100, z: 0 }), 20000);
    expect(r.fellAt).not.toBeNull();
    const [e] = kinds(r, 'structure-destroyed');
    expect(e!.body).toEqual({ kind: 'structure-destroyed', journeyId: 'j1', ref });
    expect(kinds(r, 'structure-destroyed')).toHaveLength(1);
    expect(r.state.structureFires).toBeUndefined();
    expect(r.state.felled).toEqual([{ villageId: 'knezice', ref, day: expect.any(Number) }]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(r.state.raids).toBeUndefined();
    expect(kinds(r, 'fortification-breach')).toEqual([]);
  });

  it('vcelku = po kouscích 1 / 7 / 40 taktů (přes JSON)', () => {
    const start = journey(8, targetOf(ref, at), { x: -100, z: 0 });
    const one = runRaid(worldOf(target, 8), structuredClone(start), 20000, 1);
    for (const chunk of [7, 40]) {
      const r = runRaid(
        worldOf(target, 8),
        JSON.parse(JSON.stringify(start)) as JourneyState,
        20000,
        chunk,
      );
      expect(kinds(r, 'structure-destroyed')).toEqual(kinds(one, 'structure-destroyed'));
      expect(r.fellAt! - one.fellAt!).toBeLessThan(chunk);
    }
  });

  it('útočník vidí modlu padlou hned (jako zbytek), do doručení události; pak nic', () => {
    const r = runRaid(worldOf(target, 8), journey(8, targetOf(ref, at), { x: -100, z: 0 }), 20000);
    const wrecks = journeyWrecks(r.state, 'knezice');
    const day = r.state.felled![0]!.day;
    expect(wrecks.felled).toEqual([{ villageId: 'knezice', ref, day }]);
    expect(journeyWrecks(r.state, 'lhota').felled).toBeUndefined();
    const seen = {
      villageId: 'knezice',
      trail: [],
      parts: [
        {
          key: 'sacred:60',
          pos: at,
          day: 40,
          data: {
            kind: 'sacred',
            id: 60,
            type: 'idol',
            position: { ...at, rotation: 0 },
            built: true,
          },
        },
      ],
    } as unknown as SeenCell;
    const shown = seenWithWrecks(seen, wrecks);
    expect(shown.parts[0]!.data).toMatchObject({
      kind: 'sacredRuin',
      id: 60,
      type: 'idol',
      overgrowth: 0,
    });
    expect(journeyWrecks({ ...r.state, day: day + 2 }, 'knezice').felled).toBeUndefined();
  });
});

describe('Víc skupin v jednom boji', () => {
  it('druhá skupina s Útokem na ves boj udrží – první skupina po pádu úseku odejde a stojí', () => {
    const world = worldOf(knezice(palisade(false), null), 10);
    const s = journey(10, targetOf(section, { x: 0, z: -33 }));
    delete s.parties[0]!.attack;
    const people = (ids: number[]): number[] => ids;
    const village = {
      kind: 'village' as const,
      villageId: 'knezice',
      name: 'Kněžice',
      cell: CELL,
      pos: { x: 0, z: -40 },
      houseId: 'h2',
    };
    const intents: JourneyIntent[] = [
      {
        tick: s.tick + 1,
        seq: 1,
        byPlayer: 'p1',
        body: {
          kind: 'attack',
          people: people([1, 2, 3, 4, 5, 6, 7, 8]),
          target: targetOf(section, { x: 0, z: -33 }),
        },
      },
      {
        tick: s.tick + 1,
        seq: 2,
        byPlayer: 'p1',
        body: { kind: 'attack', people: people([9, 10]), target: village },
      },
    ];
    const r = runRaid(world, s, 20000, 1, intents);
    expect(r.fellAt).not.toBeNull();
    expect(kinds(r, 'structure-destroyed')).toHaveLength(1);
    const structureParty = r.state.parties.find((p) => p.attack?.kind === 'structure');
    expect(structureParty).toBeUndefined();
    expect(kinds(r, 'raid-result')).toHaveLength(1);
  });
});

describe('Beze změny', () => {
  it('Útok na ves nenese cíl hloučků', () => {
    const world = worldOf(knezice(palisade(false), null), 8);
    const s = journey(8, targetOf(section, { x: 0, z: -33 }));
    s.parties[0]!.attack = {
      kind: 'village',
      villageId: 'knezice',
      name: 'Kněžice',
      cell: CELL,
      pos: { x: 0, z: -33 },
      houseId: 'h2',
    };
    const r = runRaid(world, s, 400);
    const b = r.state.raids?.[0]?.battle;
    expect(b).toBeDefined();
    expect(b!.groups.every((g) => g.objective === undefined)).toBe(true);
  });
});

describe('Pohled – okamžitá viditelnost (plán 2026-12-10-wooden-fire – Úloha 6)', () => {
  const seenOf = (data: object, key: string, day = 40): SeenCell =>
    ({
      villageId: 'knezice',
      trail: [],
      parts: [{ key, pos: { x: 0, z: 0 }, day, data }],
    }) as SeenCell;

  it('zapálená ohrada hoří ve znalosti mapy výpravy hned (den záznamu = den zapálení)', () => {
    const at = { x: 60, z: 0 };
    const target = knezice(null, at);
    const ref: AttackedStructureRef = { structure: 'pen', id: target.pens![0]!.id };
    const r = runRaid(worldOf(target, 8), journey(8, targetOf(ref, at), { x: -100, z: 0 }), 20000);
    const wrecks = journeyWrecks(r.state, 'knezice');
    const litDay = r.state.structureFires![0]!.litDay;
    expect(wrecks.structures).toEqual([{ ref, day: litDay }]);
    expect(journeyWrecks(r.state, 'lhota').structures).toBeUndefined();
    const pen = seenOf({ kind: 'pen', id: ref.id, built: true, progress: 1 }, `pen:${ref.id}`);
    const shown = seenWithWrecks(pen, wrecks);
    expect(shown.parts[0]).toMatchObject({ day: litDay, data: { kind: 'pen', burning: true } });
    // jiná ohrada se nemění
    expect(
      seenWithWrecks(pen, {
        ...wrecks,
        structures: [{ ref: { structure: 'pen', id: 99 }, day: litDay }],
      }),
    ).toBe(pen);
  });

  it('ves, která už ví (ohrada zmizela), a pozdější den – nic navíc', () => {
    const at = { x: 60, z: 0 };
    const target = knezice(null, at);
    const ref: AttackedStructureRef = { structure: 'pen', id: target.pens![0]!.id };
    const r = runRaid(worldOf(target, 8), journey(8, targetOf(ref, at), { x: -100, z: 0 }), 20000);
    const gone: SeenCell = { villageId: 'knezice', trail: [], parts: [] } as SeenCell;
    expect(seenWithWrecks(gone, journeyWrecks(r.state, 'knezice'))).toBe(gone);
    const later = { ...r.state, day: r.state.structureFires![0]!.litDay + 2 };
    expect(journeyWrecks(later, 'knezice').structures).toBeUndefined();
  });

  it('úsek, který padl, vidí útočník jako průlom hned – i po konci boje do doručení', () => {
    const fort = palisade(false);
    const target = knezice(fort, null);
    const r = runRaid(worldOf(target, 8), journey(8, targetOf(section, { x: 0, z: -33 })), 20000);
    expect(r.state.raids).toBeUndefined();
    const breach = kinds(r, 'fortification-breach')[0]!.body;
    if (breach.kind !== 'fortification-breach') throw new Error('průlom');
    const wrecks = journeyWrecks(r.state, 'knezice');
    expect(wrecks.breaches?.[0]).toMatchObject({
      fortificationId: breach.fortificationId,
      segments: breach.segments,
    });
    const known = seenOf({ kind: 'fortification', fort, works: [] }, 'fortification:1');
    const shown = seenWithWrecks(known, wrecks);
    const seg = (shown.parts[0]!.data as { fort: Fortification }).fort.segments;
    for (const i of breach.segments) {
      expect(seg.find((s) => s.index === i)).toMatchObject({
        state: 0,
        breachedDay: expect.any(Number),
      });
    }
    // uložená znalost se nemění; ves, která už o průlomu ví, nic neukáže
    expect(fort.segments.every((s) => s.state === 1)).toBe(true);
    expect(seenWithWrecks(shown, wrecks)).toBe(shown);
    const later = { ...r.state, day: r.state.breaches![0]!.day + 2 };
    expect(journeyWrecks(later, 'knezice').breaches).toBeUndefined();
  });
});
