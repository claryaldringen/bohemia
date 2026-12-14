import { describe, expect, it } from 'vitest';
import { churchGroupsIn, msOfTick, newJourney, outsidePresences } from '../../domain/war';
import { LAUNCH, world } from '../../domain/war/__tests__/war-fixtures';
import {
  WOODS_HOME,
  hiddenJourney,
  runWoods,
  woodsIntent,
} from '../../domain/war/__tests__/forest-fixtures';
import type { AlarmVillage } from '../../domain/war/alarm-types';
import { forestViews } from '../expedition-view';
import { partyDefenders } from '../../domain/war/patrol-fight';
import { marchGrid } from '../../domain/war/march-grid';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import { LAUNCH as L0, MEADOW, SUMMER } from '../../domain/war/__tests__/war-fixtures';
import { WAR } from '../../domain/war/rules-war';
import { presencesIn } from '../party-presence';

// Fakta o skupinách výprav na mapě (groups.md – bod 25; Martin 6. 12. 2026: „Kdo se přidá do
// cizího boje, bojuje pěšky - to je blbost, když je to jezdec ne?“): hloučky nesou jezdce na koni
// s id jejich koně – boj napadené skupiny i hosta z nich počítá sílu jezdce.

const CELL = { x: 0, y: 0 };

describe('presencesIn – jezdci hloučku', () => {
  it('jezdec na koni má ve faktech hloučku svého koně; kůň vedený za uzdu a pěšák ne', () => {
    const s = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } },
        recruits: [1, 2, 3, 4].map((personId) => ({
          ref: { villageId: 'lhota', personId },
          lord: personId === 1,
          strength: 1,
          fight: 50,
          ...(personId <= 3 ? { horseId: 50 + personId } : {}),
        })),
        startMs: msOfTick(LAUNCH, world),
      },
      world,
    );
    const [m1, m2, m3] = s.members;
    Object.assign(m1!, { mounted: true, horse: 'ridden' });
    Object.assign(m2!, { mounted: true, horse: 'ridden', horseId: undefined });
    Object.assign(m3!, { mounted: false, horse: 'led' });
    const [p] = presencesIn(s, CELL);
    const riders = p!.groups.flatMap((g) => g.riders ?? []);
    expect(riders).toEqual([{ personId: 1, horseId: 51 }, { personId: 2 }]);
    expect(p!.groups.flatMap((g) => g.members).sort()).toEqual([1, 2, 3, 4]);
  });

  it('vsi, jejichž brány kvůli výpravě zavřel správce a neotevřel – `shutGates` (Kdo zavírá bránu)', () => {
    const s = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } },
        recruits: [
          { ref: { villageId: 'lhota', personId: 1 }, lord: true, strength: 1, fight: 50 },
        ],
        startMs: msOfTick(LAUNCH, world),
      },
      world,
    );
    expect(presencesIn(s, CELL)[0]).not.toHaveProperty('shutGates');
    const alarmed = (villageId: string, gates?: { opened?: true }): AlarmVillage => ({
      villageId,
      owner: { playerId: null, npc: true, houseId: 'h2' },
      seenTick: LAUNCH,
      seenAt: { cell: CELL, pos: { x: 0, z: 0 } },
      warnTick: LAUNCH,
      by: 'villager',
      ...(gates ? { gates: { day: 1, tick: LAUNCH, threatDay: 1, ...gates } } : {}),
    });
    s.alarm = {
      villages: [alarmed('a', {}), alarmed('b', { opened: true }), alarmed('c')],
      messengers: [],
      flights: [],
      nextRef: 0,
    };
    expect(presencesIn(s, CELL)[0]!.shutGates).toEqual(['a']);
  });

  it('skupina bez jezdců – fakta beze změny (bez `riders`)', () => {
    const s = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } },
        recruits: [
          { ref: { villageId: 'lhota', personId: 1 }, lord: true, strength: 1, fight: 50 },
        ],
        startMs: msOfTick(LAUNCH, world),
      },
      world,
    );
    const [p] = presencesIn(s, CELL);
    expect(p!.groups.every((g) => !('riders' in g))).toBe(true);
  });
});

// Hustý les jako budova (plán 2026-12-08-captives-forest-herds – Úloha 10; groups.md, řádek 45 –
// „nikdo je neuvidí ani nenapadne“): hloučky v lese ve faktech nejsou – cizí Útok, Stráž ani
// tažení je nenajdou; číslo u lesa vidí jen jejich hráč (`forestViews` – pohled vlastní výpravy).
describe('presencesIn – ukrytí v hustém lese', () => {
  it('hlouček v lese ve faktech není, po Vyjít zase je; les s počtem lidí jen v pohledu hráče', () => {
    const { state, world: woods } = hiddenJourney();
    expect(presencesIn(state, WOODS_HOME.cell)).toEqual([]);
    const [forest] = forestViews(state).forests ?? [];
    expect(forest).toEqual({
      cell: WOODS_HOME.cell,
      forestId: state.groups[0]!.inside?.kind === 'forest' ? state.groups[0]!.inside.forestId : -1,
      door: state.groups[0]!.pos,
      people: 3,
      animals: 0,
    });
    const exit = woodsIntent(state.tick + 1, 2, { kind: 'exit' });
    const out = runWoods(state, [exit], woods, (s) => s.tick < state.tick + 1).state;
    expect(presencesIn(out, WOODS_HOME.cell).flatMap((p) => p.groups)).toHaveLength(1);
    expect(forestViews(out)).toEqual({});
  });
});

// Lidé v kostele (plán 2026-12-10-church-attack – Úloha 6): hloučky v kostele jsou ve faktech jen
// s `church` (dveře, lidé) – pro Útok na kostel; Útok na skupinu, Stráž a varování je vynechají
// (`outsidePresences`).
describe('presencesIn – lidé v kostele', () => {
  it('hloučky v kostele mají fakta s `church` na dveřích, ostatní venku beze změny', () => {
    const s = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } },
        recruits: [1, 2, 3].map((personId) => ({
          ref: { villageId: 'lhota', personId },
          lord: personId === 1,
          strength: 1,
          fight: 50,
        })),
        startMs: msOfTick(LAUNCH, world),
      },
      world,
    );
    const door = { x: -548, z: 60 };
    const [g] = s.groups;
    s.parties.push({ id: 99, phase: 'out', arrivedTick: s.tick });
    s.groups.push({
      ...structuredClone(g!),
      id: 98,
      party: 99,
      pos: { ...door },
      inside: { kind: 'church', villageId: 'lhota', churchId: 50, door, enteredTick: s.tick },
    });
    s.members[1]!.group = 98;
    s.members[2]!.group = 98;
    const facts = presencesIn(s, CELL);
    expect(outsidePresences(facts).flatMap((p) => p.groups.flatMap((x) => x.members))).toEqual([1]);
    expect(churchGroupsIn(facts, 'lhota', 50)).toEqual([
      {
        journeyId: 'j1',
        partyId: 99,
        playerId: 'p1',
        houseId: 'h1',
        villageId: 'lhota',
        fight: null,
        groups: [{ cell: CELL, pos: door, members: [2, 3] }],
        church: { villageId: 'lhota', churchId: 50 },
        home: s.home,
      },
    ]);
    expect(presencesIn(s, { x: 1, y: 0 })).toEqual([]);
  });
});

describe('presencesIn – odzbrojení lidé hloučku', () => {
  it('fakt disarmed hloučku se promítne do PartySpot a odzbrojený bojuje jako neozbrojený', () => {
    const s = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } },
        recruits: [1, 2].map((personId) => ({
          ref: { villageId: 'lhota', personId },
          lord: false,
          strength: 1,
          fight: 50,
        })),
        startMs: msOfTick(L0, world),
      },
      world,
    );
    s.members[0]!.disarmed = true;
    const [p] = presencesIn(s, CELL);
    const g = p!.groups[0]!;
    expect(g.disarmed).toEqual([1]);
    const home = village(
      [1, 2].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
      [],
    );
    const grid = marchGrid(MEADOW.landscape, null, home, { day: SUMMER });
    const [a, b] = partyDefenders(home, [g], SUMMER, grid);
    expect(a).toMatchObject({ personId: 1, strength: WAR.strength.defenderOther });
    expect(a!.armed).toBeUndefined();
    expect(b!.armed).toBe(true);
  });
});
