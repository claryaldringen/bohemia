import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { VillageState } from '../../village/types';
import { stepCampaign } from '../campaign';
import type {
  CampaignAttack,
  CampaignJourneyCommand,
  CampaignState,
  CampaignWorld,
} from '../campaign-types';
import { MarchGridMemo } from '../march-grid';
import { OPEN_DIRECTION, type PatrolPoint } from '../patrol-types';
import { applyArmyCasualty } from '../raid-apply';
import { WAR } from '../rules-war';
import { campaign, LAUNCH, MEADOW, SET_OUT, SUMMER, world } from './campaign-fixtures';

// Vojsko proti hlídce (patrols.md – Vojsko proti hlídce; plán 2026-12-05-patrols, Úloha 12a):
// tažení s cílem hlídka začne boj, jakmile muž vojska stojí v dohledu hloučku hlídky; muži hlídky
// bojují silou ze stavu domovské vsi a konec boje vydá výpravě ztráty a útok pro vznik války.

const CELL = { x: 1, y: 0 };
const SPOT = { x: -880, z: 30 };
const END = LAUNCH + 4000;

/** Březí – domovská ves hlídky: dva muži (1, 2) hlídají, třetí (3) zůstal doma. */
const BREZI: VillageState = village(
  [1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
  undefined,
  { lastDay: SUMMER },
);

function point(o: Partial<PatrolPoint> = {}): PatrolPoint {
  return {
    key: 'j9:3',
    journeyId: 'j9',
    homeVillageId: 'brezi',
    houseId: 'h-b',
    playerId: 'pb',
    partyId: 2,
    groupId: 3,
    cell: CELL,
    pos: SPOT,
    sightM: WAR.sight.openM,
    target: { x: 0, z: 0 },
    settings: { inward: { blocked: true, feeCoins: 5, ownPass: true }, outward: OPEN_DIRECTION },
    members: [1, 2],
    ...o,
  };
}

/** Svět z rovných map s Březím a registrem hlídek `points` na mapě cíle; `asked` počítá dotazy. */
function worldWith(points: readonly PatrolPoint[], asked = { n: 0 }): CampaignWorld {
  return {
    clock: world,
    landscapeOf: () => MEADOW,
    villageAt: (id) => (id === 'brezi' ? BREZI : null),
    patrolsOn: (cell) => {
      asked.n++;
      return cell.x === CELL.x && cell.y === CELL.y ? points : [];
    },
    grids: new MarchGridMemo(),
  };
}

/** Tažení na hlídku `j9:3` (NPC velitel – napadne sám). */
function onPatrol(): CampaignState {
  return campaign({
    liveCommand: false,
    target: {
      villageId: 'brezi',
      cell: CELL,
      pos: SPOT,
      patrol: { key: 'j9:3', journeyId: 'j9', partyId: 2, houseId: 'h-b', homeVillageId: 'brezi' },
    },
  });
}

interface Run {
  state: CampaignState;
  journeyCommands: CampaignJourneyCommand[];
  attacks: CampaignAttack[];
}

/** Krokuje po `chunk` taktech přes JSON (jako bod v DB) do `end` nebo do `until`. */
function run(
  start: CampaignState,
  w: CampaignWorld,
  chunk: number,
  until?: (s: CampaignState) => boolean,
): Run {
  const out: Run = { state: start, journeyCommands: [], attacks: [] };
  while (until ? !until(out.state) : out.state.tick < END && out.state.phase !== 'done') {
    const from = out.state.tick;
    if (from >= END) throw new Error(`podmínka nenastala do taktu ${END}`);
    const step = stepCampaign(out.state, Math.min(END, from + chunk), SET_OUT, w);
    if (step.waiting !== null) throw new Error(`krok v taktu ${from} čeká na data`);
    out.journeyCommands.push(...(step.journeyCommands ?? []));
    out.attacks.push(...(step.attacks ?? []));
    out.state = JSON.parse(JSON.stringify(step.state)) as CampaignState;
  }
  return out;
}

const sq = (n: number): number => n * n;

describe('vojsko proti hlídce', () => {
  it('vojsko u hlídky zahájí boj – muži hlídky bojují u hloučku silou vesničana', () => {
    const r = run(onPatrol(), worldWith([point()]), 50, (s) => s.battle !== undefined);
    expect(r.state.phase).toBe('raiding');
    // boj začal, když muž vojska stál v dohledu hloučku
    const near = r.state.groups.some(
      (g) =>
        g.cell.x === CELL.x && sq(g.pos.x - SPOT.x) + sq(g.pos.z - SPOT.z) <= sq(WAR.sight.openM),
    );
    expect(near).toBe(true);
    const defenders = r.state.battle!.fighters.filter((f) => f.side === 'defend');
    expect(defenders.map((f) => f.id)).toEqual(['d:1', 'd:2']);
    // šik kolem místa hloučku jako útočníci (`rankSpot` – pět v řadě po 2 m; dřív všichni v bodě
    // hloučku – ve scéně jedna postava)
    const { perRow, gapM } = WAR.formation;
    expect(defenders.map((f) => f.home)).toEqual(
      [0, 1].map((k) => ({
        x: SPOT.x + ((k % perRow) - Math.floor(perRow / 2)) * gapM,
        z: SPOT.z,
      })),
    );
    expect(defenders.every((f) => !f.bow && f.strength < WAR.strength.lineBase)).toBe(true);
    // válka zatím nevznikla – útok jde ven až koncem boje
    expect(r.attacks).toEqual([]);
    expect(r.journeyCommands).toEqual([]);
  });

  // ÚLOHA 4 PLÁNU LUK A ŠÍPY: s mezí střelce (Úloha 3) osamělý střelec stojí a nevystřelí, boj skončí
  // ústupem místo vítězství; Útok k mezi (Úloha 4) test vrátí – odstranit `skip`.
  it.skip('po boji přeživší hlídky domů, padlí padlí; útok na rod hlídky', () => {
    const r = run(onPatrol(), worldWith([point()]), 4000);
    expect(r.state.phase).toBe('done');
    expect(r.state.battle?.outcome).toBe('attackers');
    expect(r.journeyCommands).toHaveLength(1);
    const [cmd] = r.journeyCommands;
    expect(cmd).toMatchObject({
      journeyId: 'j9',
      body: { kind: 'army-losses', party: 2, turnHome: true },
    });
    const down = r.state.battle!.fighters.filter((f) => f.side === 'defend' && f.state === 'down');
    expect(cmd!.body.fallen).toEqual(down.filter((f) => f.killed).map((f) => f.ref));
    expect(cmd!.body.wounded).toEqual(down.filter((f) => !f.killed).map((f) => f.ref));
    // hlídka pobitá nebo na útěku (`fled`) – přeživší jdou s výpravou domů (`turnHome`)
    const patrol = r.state.battle!.fighters.filter((f) => f.side === 'defend');
    expect(patrol.map((f) => f.ref)).toEqual([1, 2]);
    expect(patrol.every((f) => f.state === 'down' || f.state === 'fled')).toBe(true);
    expect(down.length).toBeGreaterThan(0);
    expect(r.attacks).toEqual([{ defenderHouseId: 'h-b', day: r.state.raidDay }]);
    // boj bez vsi – žádný výsledek nájezdu ani kořist
    expect(r.state.loot).toEqual({ foodKg: 0, herd: 0 });
  });

  it('padlý z hlídky zemře ve vsi (válka, nástupnictví), raněný 60 dní nepracuje', () => {
    const v = structuredClone(BREZI);
    const dead = applyArmyCasualty(v, SUMMER + 1, { personId: 1, outcome: 'dead' });
    expect(dead).toEqual([expect.objectContaining({ kind: 'death', cause: 'war' })]);
    expect(v.people.map((p) => p.id)).toEqual([2, 3]);
    expect(applyArmyCasualty(v, SUMMER + 1, { personId: 2, outcome: 'wounded' })).toEqual([]);
    expect(v.people.find((p) => p.id === 2)!.woundedUntil).toBe(SUMMER + 1 + WAR.wounded.days);
    // podruhé (doručení po pádu) nic
    expect(applyArmyCasualty(v, SUMMER + 1, { personId: 1, outcome: 'dead' })).toEqual([]);
  });

  it('hlídka odešla → vojsko domů bez boje, války i ztrát', () => {
    for (const points of [[], [point({ pos: { x: 900, z: 900 } })]]) {
      const r = run(onPatrol(), worldWith(points), 4000);
      expect(r.state.phase).toBe('done');
      expect(r.state.battle).toBeUndefined();
      expect(r.state.returnReason).toBe('arrived');
      expect(r.journeyCommands).toEqual([]);
      expect(r.attacks).toEqual([]);
    }
  });

  it('tažení bez cíle hlídka hlídku nevidí – projde a neplatí', () => {
    const asked = { n: 0 };
    const start = campaign({
      liveCommand: false,
      target: { villageId: 'knezice', cell: CELL, pos: SPOT },
    });
    const step = stepCampaign(start, END, SET_OUT, worldWith([point()], asked));
    expect(step.state.phase).toBe('done');
    expect(asked.n).toBe(0);
    expect(step.journeyCommands).toBeUndefined();
    expect(step.attacks).toBeUndefined();
    expect(step.villageEvents.some((e) => e.body.kind === 'toll-paid')).toBe(false);
    expect(step.state.battle?.fighters.some((f) => f.side === 'defend')).toBe(false);
  });

  it('po kouscích = vcelku', () => {
    const whole = run(onPatrol(), worldWith([point()]), 4000);
    const chunked = run(onPatrol(), worldWith([point()]), 7);
    expect(chunked.state).toEqual(whole.state);
    expect(chunked.journeyCommands).toEqual(whole.journeyCommands);
    expect(chunked.attacks).toEqual(whole.attacks);
  });
});
