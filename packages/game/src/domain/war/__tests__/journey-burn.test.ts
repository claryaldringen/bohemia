import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Dwelling, DwellingType, Person, VillageState } from '../../village/types';
import type { CampaignAttack, CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { buildingBurnAt, burnNeed, thatchedRoof } from '../journey-burn';
import { journeyWrecks, seenWithWrecks } from '../journey-site';
import type { SeenCell } from '../seen';
import type { BuildingTarget, JourneyCommand, JourneyIntent, JourneyState } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { WAR } from '../rules-war';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Útok skupiny na dřevěnou stavbu (groups.md – Rozhodnutí Martina 31–35): skupina dojde ke stavbě
// a zapálí ji – doškovou střechu hned, srub se šindelem nanošenou slámou a senem či otepi; hotovo –
// ves dostane `building-fire` (požár jako náhodný), válka prvním útokem. Pohled bere zapálení hned.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const TARGET_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
const man = (id: number, age = 30): Person => kin({ id, age, sex: 'male' }, SUMMER);

const house = (type: DwellingType): Dwelling => ({
  id: 7,
  type,
  builtDay: SUMMER - 400,
  condition: 1,
  position: { x: -540, z: 60, rotation: 0 },
});

function knezice(type: DwellingType = 'polozemnice', hayKg = 0): VillageState {
  const v = village([man(1), man(2)], [house(type)], { lastDay: SUMMER });
  if (hayKg > 0) v.hay = { kg: hayKg, mowing: null } as VillageState['hay'];
  return v;
}

function worldOf(target: VillageState): CampaignWorld {
  const villages: Record<string, VillageState> = {
    lhota: village([man(1, 40), man(2), man(3)], undefined, { lastDay: SUMMER }),
    knezice: target,
  };
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET_MAP : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
  };
}

const T: BuildingTarget = {
  kind: 'building',
  villageId: 'knezice',
  dwellingId: 7,
  houseId: 'h2',
  cell: CELL,
  pos: { x: -540, z: 60 },
};

/** Výprava `j1` (lidé 1–3 Lhoty) stojí na mapě Kněžic ≈ 50 m od stavby. */
function journey(): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [1, 2, 3].map((id) => ({
        ref: { villageId: 'lhota', personId: id },
        lord: id === 1,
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
    g.pos = { x: -580, z: 30 };
    g.goal = null;
    g.arrived = true;
  }
  return s;
}

function command(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

const ATTACK = command(LAUNCH + 1, 1, { kind: 'attack', target: T });

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  attacks: CampaignAttack[];
}

/** Po jednom taktu `n` taktů (nebo do konce výpravy). */
function run(world: CampaignWorld, intents: readonly JourneyIntent[], n: number): Run {
  let state = journey();
  const events: NewVillageEvent[] = [];
  const attacks: CampaignAttack[] = [];
  for (let i = 0; i < n && !journeyFinished(state); i++) {
    const step = stepJourney(state, state.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    attacks.push(...(step.attacks ?? []));
    state = step.state;
  }
  return { state, events, attacks };
}

const fires = (r: Run): NewVillageEvent[] =>
  r.events.filter((e) => e.body.kind === 'building-fire');

describe('útok skupiny na dřevěnou stavbu', () => {
  it('doškovou střechu muži zapálí hned u stavby – ves dostane požár další den, válka jednou', () => {
    const r = run(worldOf(knezice('polozemnice')), [ATTACK], 200);
    const [fire] = fires(r);
    expect(fire).toBeDefined();
    expect(fire!.villageId).toBe('knezice');
    expect(fire!.body).toEqual({ kind: 'building-fire', journeyId: 'j1', dwellingId: 7 });
    const job = r.state.burns?.[0];
    expect(job).toMatchObject({ need: WAR.burn.thatchManHours, litDay: fire!.day - 1 });
    expect(r.attacks).toEqual([{ defenderHouseId: 'h2', day: expect.any(Number) }]);
    expect(fires(r)).toHaveLength(1);
    // útok skončil, skupina u stavby už nezapaluje
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(buildingBurnAt(r.state, r.state.groups[0]!)).toBeNull();
  });

  it('srub se šindelem: muži nanesou slámu a seno ze stohu – ubude ho vsi', () => {
    const r = run(worldOf(knezice('srub', 500)), [ATTACK], 400);
    const [fire] = fires(r);
    expect(fire?.body).toEqual({
      kind: 'building-fire',
      journeyId: 'j1',
      dwellingId: 7,
      stackKg: WAR.burn.stackKg,
    });
    expect(r.state.burns?.[0]?.need).toBe(WAR.burn.fuelManHours);
  });

  it('srub bez stohu a bez lesa: není čím zapálit – útok skončí, válka nezačne', () => {
    const r = run(worldOf(knezice('srub')), [ATTACK], 200);
    expect(fires(r)).toEqual([]);
    expect(r.attacks).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('stavba, která už nestojí – útok skončí bez požáru', () => {
    const v = knezice();
    v.dwellings = [];
    const r = run(worldOf(v), [ATTACK], 50);
    expect(fires(r)).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('druh střechy: srub a roubený dvorec mají šindel, ostatní došky', () => {
    const thatched = (['zemnice', 'polozemnice', 'vypleteny', 'dvorec'] as const).every(
      thatchedRoof,
    );
    expect(thatched).toBe(true);
    expect(thatchedRoof('srub')).toBe(false);
    expect(thatchedRoof('dvorec-srub')).toBe(false);
  });

  it('palivo podle vzdálenosti lesa: do 100 m základ, dál × vzdálenost', () => {
    const v = knezice('srub');
    const d = v.dwellings[0]!;
    const near = { x: d.position.x + 60, z: d.position.z };
    const far = { x: d.position.x + 300, z: d.position.z };
    expect(burnNeed(v, d, near)).toEqual({ need: WAR.burn.fuelManHours, stackKg: 0 });
    expect(burnNeed(v, d, far)?.need).toBeCloseTo(WAR.burn.fuelManHours * 3, 9);
    expect(burnNeed(v, d, null)).toBeNull();
  });

  it('pohled: zapálená stavba hoří hned – do dne po zapálení; přeseknutý most zmizí', () => {
    const r = run(worldOf(knezice('polozemnice')), [ATTACK], 200);
    const litDay = r.state.burns![0]!.litDay!;
    r.state.bridgeCuts = [{ villageId: 'knezice', bridgeId: 3, done: 50, fell: true }];
    expect(journeyWrecks(r.state, 'knezice')).toEqual({
      bridges: [3],
      burning: [{ id: 7, day: litDay }],
    });
    expect(journeyWrecks(r.state, 'lhota')).toEqual({ bridges: [], burning: [] });
    expect(journeyWrecks({ ...r.state, day: litDay + 2 }, 'knezice').burning).toEqual([]);
    const seen: SeenCell = {
      villageId: 'knezice',
      trail: [],
      parts: [
        {
          key: 'dwelling:7',
          pos: { x: -540, z: 60 },
          day: litDay,
          data: { kind: 'dwelling', ...house('polozemnice') },
        },
        {
          key: 'bridge:3',
          pos: { x: 0, z: 0 },
          day: litDay,
          data: {
            kind: 'bridge',
            id: 3,
            bridge: 'wood',
            ends: [
              [0, 0],
              [0, 20],
            ],
          },
        },
      ],
    } as SeenCell;
    const shown = seenWithWrecks(seen, journeyWrecks(r.state, 'knezice'));
    expect(shown.parts[0]!.data).toMatchObject({ kind: 'dwelling', burning: true });
    expect(shown.parts[1]!.data).toMatchObject({ kind: 'bridge', gone: 'cut' });
    expect(seenWithWrecks(seen, { bridges: [], burning: [] })).toBe(seen);
  });
});
