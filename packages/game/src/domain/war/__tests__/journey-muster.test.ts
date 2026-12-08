import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageState } from '../../village/types';
import type { CampaignWorld } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import { newMusterJourney } from '../journey-muster';
import type { JourneyCommand, JourneyIntent, JourneyRecruit, JourneyState } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Svolaní muži (groups.md – body 12, 12d a 12e; Martin 6. 12. 2026: „Tam záleží, jestl ivazal jen
// pošle muže a nebo je sám vede“): příkaz `muster` založí novou skupinu z lidí jiné vsi – vyjdou od
// dvorce své vsi (nebo stojí u pána – muži ze služby) a jdou, kam je rozkaz pošle; s NPC velitelem
// (`npcLead`) ji hráč řídí jen celou.

const LHOTA = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: -300, z: 5 } };
const GO_LHOTA = { kind: 'go', cell: LHOTA.cell, pos: LHOTA.pos } as const;

const man = (id: number, age = 25): Person => kin({ id, age, sex: 'male' }, SUMMER);

function worldOf(): CampaignWorld {
  const vs: Record<string, VillageState> = {
    lhota: village([man(1, 40), man(2)]),
    brod: village([man(11, 40), man(12), man(13)]),
  };
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    partiesOn: () => [],
  };
}

function recruit(villageId: string, personId: number): JourneyRecruit {
  return { ref: { villageId, personId }, lord: false, strength: 0.4, fight: 0 };
}

function command(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

const BROD_MEN = [recruit('brod', 11), recruit('brod', 12), recruit('brod', 13)];

function stepUntil(
  start: JourneyState,
  intents: readonly JourneyIntent[],
  done: (s: JourneyState) => boolean,
  limit = 3000,
): JourneyState {
  let state = start;
  while (!done(state) && state.tick < start.tick + limit) {
    const step = stepJourney(state, state.tick + 20, intents, worldOf());
    expect(step.waiting).toBeNull();
    state = step.state;
  }
  return state;
}

const brodAtLhota = (s: JourneyState): boolean =>
  s.groups
    .filter((g) => s.members.some((m) => m.group === g.id && m.ref.villageId === 'brod'))
    .every((g) => g.arrived && sameCell(g.cell, LHOTA.cell) && g.pos.x === LHOTA.pos.x);

describe('svolaní muži jdou na sraz (Úloha B8)', () => {
  it('NPC vojvoda s muži svého rodu vyjde od svého dvorce a dojde do vsi srazu – vede je on', () => {
    const start = newMusterJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: LHOTA,
        startMs: msOfTick(LAUNCH, clock),
      },
      { kind: 'muster', recruits: BROD_MEN, homes: [BROD], order: GO_LHOTA, npcLead: 11 },
      clock,
    );
    // výprava hráče (pána) s domovem ve vsi srazu; muži stojí u dvorce Brodu
    expect(start.home).toEqual(LHOTA);
    expect(start.homes).toEqual({ brod: BROD });
    expect(start.parties).toHaveLength(1);
    expect(start.parties[0]!.npcLead).toEqual({ personId: 11 });
    expect(start.members.map((m) => m.ref.personId)).toEqual([11, 12, 13]);
    expect(start.groups.every((g) => sameCell(g.cell, BROD.cell))).toBe(true);
    const met = stepUntil(start, [], brodAtLhota);
    expect(brodAtLhota(met)).toBe(true);
    expect(met.parties[0]!.npcLead).toEqual({ personId: 11 });
  });

  it('výprava skončí dřív než záměr `muster` – svolaní muži jsou hned doma', () => {
    const start = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: LHOTA,
        recruits: [],
        startMs: msOfTick(LAUNCH, clock),
      },
      clock,
    );
    const end = stepJourney(start, LAUNCH + 5000, [], worldOf()).state.tick;
    const late = command(end + 40, 1, {
      kind: 'muster',
      recruits: BROD_MEN,
      homes: [BROD],
      order: GO_LHOTA,
    });
    const r = stepJourney(start, end, [late], worldOf());
    expect(r.state.phase).toBe('done');
    const day = r.state.day + 1;
    expect(r.villageEvents).toContainEqual(
      expect.objectContaining({
        villageId: 'brod',
        day,
        body: { kind: 'away-ends', refId: 'j1', untilDay: day, personIds: [11, 12, 13] },
      }),
    );
  });

  it('do běžící výpravy pána přijde NPC skupina záměrem `muster` – vlastní skupina vedle lidí pána', () => {
    const start = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: LHOTA,
        recruits: [recruit('lhota', 1)],
        startMs: msOfTick(LAUNCH, clock),
      },
      clock,
    );
    const intents = [
      command(LAUNCH + 2, 1, {
        kind: 'muster',
        recruits: BROD_MEN,
        homes: [BROD],
        order: GO_LHOTA,
        npcLead: 11,
      }),
    ];
    const early = stepJourney(start, LAUNCH + 2, intents, worldOf()).state;
    expect(early.parties).toHaveLength(2);
    const npc = early.parties.find((p) => p.npcLead)!;
    expect(npc.npcLead).toEqual({ personId: 11 });
    const npcGroups = early.groups.filter((g) => g.party === npc.id);
    expect(npcGroups.every((g) => sameCell(g.cell, BROD.cell))).toBe(true);
    // muž pána zůstal ve své skupině
    const lordMan = early.members.find((m) => m.ref.personId === 1)!;
    expect(early.groups.find((g) => g.id === lordMan.group)!.party).not.toBe(npc.id);
    // rozkaz jednomu muži NPC skupiny se zahodí – vede je velitel
    const met = stepUntil(early, intents, brodAtLhota);
    const tick = met.tick + 1;
    const part = stepJourney(
      met,
      tick,
      [command(tick, 2, { kind: 'order', order: { kind: 'home' }, people: [12] })],
      worldOf(),
    ).state;
    expect(part.parties.find((p) => p.npcLead)!.phase).toBe('out');
  });

  it('muži ze služby stojí u pána (`at`) – rozkaz pána je vede, Domů jdou do své vsi', () => {
    const start = newMusterJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: LHOTA,
        startMs: msOfTick(LAUNCH, clock),
      },
      {
        kind: 'muster',
        recruits: [recruit('brod', 12)],
        homes: [BROD],
        at: { cell: LHOTA.cell, pos: LHOTA.pos },
        order: { kind: 'go', cell: LHOTA.cell, pos: { x: 300, z: 5 } },
      },
      clock,
    );
    expect(start.parties[0]!.npcLead).toBeUndefined();
    expect(start.groups.every((g) => sameCell(g.cell, LHOTA.cell))).toBe(true);
    const tick = start.tick + 1;
    const home = stepJourney(
      start,
      tick,
      [command(tick, 1, { kind: 'order', order: { kind: 'home' } })],
      worldOf(),
    ).state;
    expect(home.groups.map((g) => g.goal)).toEqual([{ cell: BROD.cell, pos: BROD.pos }]);
  });
});
