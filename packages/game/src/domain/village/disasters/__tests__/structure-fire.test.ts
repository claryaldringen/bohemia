import { describe, expect, it } from 'vitest';
import { deriveSeed } from '../../../landscape/random';
import { applyInboxDay, type VillageEventBody } from '../../core/inbox';
import { cloneState } from '../../core/clone';
import { sacredHappiness } from '../../people/sacred';
import { spreadFrom } from '../fire';
import { destroyStructure, sectionSegments, structureStands } from '../structure-fire';
import { penSquares } from '../../livestock/pens';
import { rotatedSquareCorners } from '../../placement/square-grid';
import { DWELLING_FOOTPRINT_M } from '../../rules';
import type {
  AttackedStructureRef,
  Fortification,
  FortSegment,
  Pen,
  VillageState,
} from '../../types';
import { START, horse, horseVillage, horsePen } from '../../__tests__/horse-fixtures';

// Stavba zničená útokem (plán 2026-12-10-wooden-fire – Úloha 2): ohrada zmizí a zvířata zůstanou
// bez ohrady, oheň přeskočí na blízké domy; u úseku a brány jen kronika s druhem hradby.

const DAY = START + 5;
const SEED = 4321;
const PEN: AttackedStructureRef = { structure: 'pen', id: 90 };
/** Dům 500 (zemnice) stojí na x = 30 – ohrada vedle něj. */
const HOUSE = 500;

/** Ves s ohradou koní 90 (dva koně) daleko od domů. */
function penVillage(x = -400): VillageState {
  const state = horseVillage([horse(1, 5), horse(2, 4)], 1);
  state.pens = [{ ...state.pens![0]!, x, z: 0 }];
  return state;
}

/** Střed ohrady `gapM` od východního okraje domu 500 (axis-aligned obrys). */
function penBeside(state: VillageState, gapM: number): void {
  const house = state.dwellings.find((d) => d.id === HOUSE)!;
  const width = DWELLING_FOOTPRINT_M[house.type].width;
  state.pens![0] = { ...state.pens![0]!, x: house.position.x + width / 2 + gapM + 7.5, z: 0 };
}

function segment(index: number, extra: Partial<FortSegment> = {}): FortSegment {
  return { index, builtDay: START - 100, state: 1, ...extra };
}

/** Palisáda o 8 dílech s branami v dílech 0 a 4 – dva úseky (díly 1–3 a 5–7 bez dílu s branou). */
function fortVillage(segments: FortSegment[] = Array.from({ length: 8 }, (_, i) => segment(i))) {
  const state = penVillage();
  const gate = (s: number): Fortification['gates'][number] => ({
    segment: s,
    offsetM: 7,
    x: 0,
    z: 0,
  });
  state.fortifications = [{ id: 4, kind: 'palisade', segments, gates: [gate(0), gate(4)] }];
  return state;
}

const SECTION: AttackedStructureRef = { structure: 'section', fortificationId: 4, segment: 0 };
const GATE: AttackedStructureRef = { structure: 'gate', fortificationId: 4, segment: 4 };

function pen(state: VillageState): Pen | undefined {
  return state.pens?.find((p) => p.id === 90);
}

describe('ohrada zničená útokem', () => {
  it('ohrada zmizí, koně jsou bez ohrady, kronika „zapálil ohradu“', () => {
    const state = penVillage();
    const events = destroyStructure(state, DAY, PEN, true, SEED);
    expect(pen(state)).toBeUndefined();
    expect(state.pens).toBeUndefined();
    expect(state.looseHorses?.map((h) => h.id)).toEqual([1, 2]);
    expect(events).toEqual([
      { day: DAY, kind: 'structure-destroyed', structure: 'pen', id: 90, burned: true },
    ]);
  });

  it('voli ohrady jsou bez ohrady, stáda (počty) se nemění, nikdo nezahyne', () => {
    const state = penVillage();
    const team: Pen = {
      ...horsePen(91, []),
      species: 'team',
      x: -300,
      z: 0,
      oxen: [{ trainedDay: START - 100 }, { trainedDay: START - 90 }],
    };
    delete team.horses;
    state.pens!.push(team);
    state.livestock = {
      herds: { cow: 6, sheep: 9, goat: 2, pig: 0 },
      young: { cow: 0, sheep: 0, goat: 0, pig: 0 },
    };
    const stock = JSON.stringify(state.livestock);
    const people = state.people.length;
    destroyStructure(state, DAY, { structure: 'pen', id: 91 }, true, SEED);
    expect(state.looseOxen).toHaveLength(2);
    expect(state.pens!.map((p) => p.id)).toEqual([90]);
    expect(JSON.stringify(state.livestock)).toBe(stock);
    expect(state.people).toHaveLength(people);
  });

  it('rozestavěné rozšíření a rádlo zmizí s ohradou, cizí stavba zůstane', () => {
    const state = penVillage();
    const build = (id: number, kind: 'pen' | 'ard', penId: number | null): never =>
      ({
        id,
        kind,
        penId,
        position: null,
        dwellingType: null,
        workDone: 0,
        workNeeded: 10,
      }) as never;
    state.constructions = [build(1, 'pen', 90), build(2, 'ard', 90), build(3, 'pen', 91)];
    destroyStructure(state, DAY, PEN, false, SEED);
    expect(state.constructions.map((c) => c.id)).toEqual([3]);
  });

  it('oheň z ohrady přeskočí na dům do 6 m (pásmo 70 %), na vzdálený ne', () => {
    let hit = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const near = penVillage();
      penBeside(near, 2);
      const expected = spreadFrom(
        near,
        DAY,
        penSquares(pen(near)!).map((s) => rotatedSquareCorners(s.x, s.z, 15, 0)),
        deriveSeed(seed, 'pen:90'),
      );
      destroyStructure(near, DAY, PEN, true, seed);
      expect(near.disasters?.arson?.dwellingIds ?? []).toEqual(expected);
      if (expected.includes(HOUSE)) hit++;
      const far = penVillage();
      destroyStructure(far, DAY, PEN, true, seed);
      expect(far.disasters?.arson).toBeUndefined();
    }
    // 70 % ze 40 pokusů – pásmo 70 %, ne vždy a ne nikdy
    expect(hit).toBeGreaterThan(15);
    expect(hit).toBeLessThan(40);
  });

  it('dvakrát týž den = jednou, zbořená či nedostavěná ohrada nic', () => {
    const state = penVillage();
    expect(destroyStructure(state, DAY, PEN, true, SEED)).toHaveLength(1);
    expect(destroyStructure(state, DAY, PEN, true, SEED)).toEqual([]);
    const building = penVillage();
    building.pens![0]!.builtDay = null;
    expect(destroyStructure(building, DAY, PEN, true, SEED)).toEqual([]);
    expect(pen(building)).toBeDefined();
  });

  it('událost schránky `structure-destroyed` projde přes applyInboxDay, dva útoky = jeden zápis', () => {
    const state = penVillage();
    const body: VillageEventBody = {
      kind: 'structure-destroyed',
      journeyId: 'j1',
      ref: PEN,
      burned: true,
    };
    const events = [1, 2].map((seq) => ({
      id: `e${seq}`,
      villageId: 'v',
      day: DAY,
      seq,
      body: { ...body, journeyId: `j${seq}` } as VillageEventBody,
    }));
    const chronicle = applyInboxDay(state, DAY, events);
    expect(chronicle.filter((e) => e.kind === 'structure-destroyed')).toHaveLength(1);
    expect(pen(state)).toBeUndefined();
  });
});

describe('úsek a brána zničené útokem', () => {
  it('jen kronika s druhem hradby a burned, stav hradby beze změny', () => {
    const state = fortVillage();
    const before = JSON.stringify(state.fortifications);
    const events = destroyStructure(state, DAY, SECTION, true, SEED);
    expect(events).toEqual([
      {
        day: DAY,
        kind: 'structure-destroyed',
        structure: 'palisade',
        id: 0,
        fortificationId: 4,
        burned: true,
      },
    ]);
    expect(JSON.stringify(state.fortifications)).toBe(before);
    const gate = destroyStructure(state, DAY, GATE, false, SEED);
    expect(gate).toEqual([
      { day: DAY, kind: 'structure-destroyed', structure: 'gate', id: 4, fortificationId: 4 },
    ]);
  });

  it('druh hradby podle úseku (polský plot, hradba na valu)', () => {
    const fence = fortVillage();
    fence.fortifications![0]!.kind = 'fence';
    expect(destroyStructure(fence, DAY, SECTION, false, SEED)[0]).toMatchObject({
      structure: 'fence',
    });
    const walkway = fortVillage();
    Object.assign(walkway.fortifications![0]!, { kind: 'rampart', top: 'walkway' });
    expect(destroyStructure(walkway, DAY, SECTION, false, SEED)[0]).toMatchObject({
      structure: 'walkway',
    });
  });

  it('dvakrát týž den = jednou (i po zápisu do kroniky), jiný den znovu', () => {
    const state = fortVillage();
    const first = destroyStructure(state, DAY, SECTION, false, SEED);
    state.chronicle.push(...first);
    expect(destroyStructure(state, DAY, SECTION, false, SEED)).toEqual([]);
    expect(destroyStructure(state, DAY + 1, SECTION, false, SEED)).toHaveLength(1);
    const batch = applyInboxDay(
      fortVillage(),
      DAY,
      [1, 2].map((seq) => ({
        id: `e${seq}`,
        villageId: 'v',
        day: DAY,
        seq,
        body: { kind: 'structure-destroyed', journeyId: `j${seq}`, ref: SECTION } as const,
      })),
    );
    expect(batch).toHaveLength(1);
  });
});

describe('structureStands a sectionSegments', () => {
  it('celý úsek stojí, díly bez dílu s branou', () => {
    const state = fortVillage();
    expect(structureStands(state, DAY, SECTION)).toBe('ok');
    expect(sectionSegments(state, DAY, SECTION)).toEqual([1, 2, 3]);
    expect(sectionSegments(state, DAY, { ...SECTION, segment: 4 })).toEqual([5, 6, 7]);
    expect(structureStands(state, DAY, GATE)).toBe('ok');
    expect(sectionSegments(state, DAY, GATE)).toEqual([]);
  });

  it('obvod bez brány – všechny díly', () => {
    const state = fortVillage();
    state.fortifications![0]!.gates = [];
    expect(sectionSegments(state, DAY, SECTION)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('prolomený a zbořený díl se nepočítá, bez stojícího dílu je úsek `breached`', () => {
    const segments = Array.from({ length: 8 }, (_, i) =>
      i === 1
        ? segment(i, { breachedDay: 20, state: 0 })
        : i === 2
          ? segment(i, { demolishedDay: 20 })
          : segment(i),
    );
    const state = fortVillage(segments);
    expect(sectionSegments(state, DAY, SECTION)).toEqual([3]);
    state.fortifications![0]!.segments[3] = segment(3, { breachedDay: 21, state: 0 });
    expect(sectionSegments(state, DAY, SECTION)).toEqual([]);
    expect(structureStands(state, DAY, SECTION)).toBe('breached');
    expect(structureStands(state, DAY, { ...SECTION, segment: 4 })).toBe('ok');
  });

  it('úsek jen val je `rampart`, nedostavěný úsek a neznámé opevnění `gone`', () => {
    const state = fortVillage();
    state.fortifications![0]!.kind = 'rampart';
    expect(structureStands(state, DAY, SECTION)).toBe('rampart');
    const building = fortVillage(
      Array.from({ length: 8 }, (_, i) => segment(i, i < 4 ? { builtDay: null } : {})),
    );
    expect(structureStands(building, DAY, SECTION)).toBe('gone');
    expect(structureStands(building, DAY, { ...SECTION, fortificationId: 9 })).toBe('gone');
  });

  it('brána v prolomeném dílu `breached`, zbořená brána `gone`', () => {
    const state = fortVillage();
    state.fortifications![0]!.segments[4] = segment(4, { breachedDay: 20, state: 0 });
    expect(structureStands(state, DAY, GATE)).toBe('breached');
    state.fortifications![0]!.gates[1]!.demolishedDay = 20;
    expect(structureStands(state, DAY, GATE)).toBe('gone');
  });

  it('ohrada: hotová `ok`, rozestavěná či neznámá `gone`', () => {
    const state = penVillage();
    expect(structureStands(state, DAY, PEN)).toBe('ok');
    expect(structureStands(state, DAY, { structure: 'pen', id: 5 })).toBe('gone');
    state.pens![0]!.builtDay = null;
    expect(structureStands(state, DAY, PEN)).toBe('gone');
    const clone = cloneState(state);
    expect(clone.pens).toHaveLength(1);
  });
});

describe('modla a svatyně podetnuté útokem (Martin 10. 12. 2026: „Podetnout“)', () => {
  const IDOL: AttackedStructureRef = { structure: 'idol', id: 60 };
  const SHRINE: AttackedStructureRef = { structure: 'shrine', id: 61 };

  function sacredVillage(): VillageState {
    const state = penVillage();
    state.sacredBuildings = [
      { id: 60, kind: 'idol', position: { x: 100, z: 100, rotation: 0 }, builtDay: START - 50 },
      { id: 61, kind: 'shrine', position: { x: 140, z: 100, rotation: 0 }, builtDay: START - 50 },
    ];
    return state;
  }

  it('modla zmizí jako po pádu – zbytek, štěstí přestane, bez znesvěcení, kronika „podťal“', () => {
    const state = sacredVillage();
    const before = sacredHappiness(state, DAY, null);
    const events = destroyStructure(state, DAY, IDOL, false, SEED);
    expect(structureStands(state, DAY, IDOL)).toBe('gone');
    expect(structureStands(state, DAY, SHRINE)).toBe('ok');
    expect(state.sacredRuins).toEqual([
      { id: 60, kind: 'idol', position: { x: 100, z: 100, rotation: 0 }, day: DAY },
    ]);
    expect(sacredHappiness(state, DAY, null)).toBeLessThan(before);
    expect(state.faith?.desecrated).toBeUndefined();
    expect(events).toEqual([{ day: DAY, kind: 'structure-destroyed', structure: 'idol', id: 60 }]);
  });

  it('svatyně: zmizí modla uprostřed, štěstí +25 pryč; zničená stavba podruhé nic', () => {
    const state = sacredVillage();
    const events = destroyStructure(state, DAY, SHRINE, false, SEED);
    expect(state.sacredBuildings?.map((b) => b.id)).toEqual([60]);
    expect(state.sacredRuins?.map((r) => r.kind)).toEqual(['shrine']);
    expect(events).toHaveLength(1);
    expect(destroyStructure(state, DAY, SHRINE, false, SEED)).toEqual([]);
    expect(state.sacredRuins).toHaveLength(1);
  });
});
