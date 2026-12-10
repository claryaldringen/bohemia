import { describe, expect, it } from 'vitest';
import type { VillageEventBody } from '../../village/core/inbox';
import { DAY, kin, village } from '../../village/__tests__/kin-fixtures';
import type { Dwelling, Person, VillageState } from '../../village/types';
import { stepCampaign } from '../campaign';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { defenderRoster } from '../defenders';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type { JourneyIntent, JourneyState, VillageTarget } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import {
  applyCampaignReturn,
  applyGuardLosses,
  applyRaidResult,
  noLoot,
  type RaidResult,
} from '../raid-apply';
import { WAR } from '../rules-war';
import { msOfTick } from '../ticks';
import {
  campaign,
  flat,
  LAUNCH,
  member,
  SET_OUT,
  SUMMER,
  world as clock,
} from './campaign-fixtures';

// Toulec v nájezdu a obraně vsi (archery.md – Pravidla 1, 4, 5; plán luku – Úloha 5b): obránce střílí
// jen s lukem a svým toulcem, po boji se toulce vracejí do vsi a vojsku, vzdaný o luk přijde a bojiště
// drží ten, kdo vyhrál (kořist útočníka nese tažení domů, kořist obrany jde do zásoby vsi).

const FULL = WAR.archery.quiver;
const SOLDIER_DAY = SUMMER - 30 * 365;

const house = (id: number, x: number): Dwelling => ({
  id,
  type: 'zemnice',
  builtDay: 0,
  condition: 1,
  position: { x, z: 0, rotation: 0 },
});

describe('obránce vsi střílí jen s lukem a svým toulcem', () => {
  const dwellings = [house(1, 0)];
  const lineMan = (id: number, extra: Partial<Person> = {}): Person => ({
    ...kin({ id, age: 30, sex: 'male', home: 1 }),
    line: true,
    arms: { combat: 50, bow: 50, riding: 0 },
    ...extra,
  });

  it('vesničan bez luku nestřílí; s Person.hasBow ano; muž rodu s neplným toulcem nese, kolik má', () => {
    const roster = defenderRoster(
      village(
        [
          lineMan(1, { hasBow: true }),
          lineMan(2, { hasBow: true, quiver: 5 }),
          kin({ id: 3, age: 30, sex: 'male', home: 1 }),
          { ...kin({ id: 4, age: 30, sex: 'male', home: 1 }), hasBow: true, quiver: 7 },
        ],
        dwellings,
      ),
      DAY,
    );
    const by = (id: number) => roster.find((d) => d.personId === id)!;
    expect(by(1)).toMatchObject({ bow: true });
    expect(by(1).quiver).toBeUndefined();
    expect(by(2)).toMatchObject({ bow: true, quiver: 5 });
    expect(by(3).bow).toBe(false);
    expect(by(4)).toMatchObject({ bow: true, quiver: 7 });
  });

  it('muž rodu bez luku (Person.hasBow chybí) bojuje zblízka, s hasBow s plným toulcem', () => {
    const [plain, armed] = defenderRoster(
      village([lineMan(1), lineMan(2, { hasBow: true })], dwellings),
      DAY,
    );
    expect(plain).toMatchObject({ line: true, bow: false });
    expect(armed).toMatchObject({ line: true, bow: true });
    expect(armed!.quiver).toBeUndefined();
  });
});

describe('výsledek nájezdu: toulce, kořist obrany a návrat do vsi', () => {
  const base = (extra: Partial<RaidResult> = {}): RaidResult => ({
    campaignId: 'c1',
    leader: 'Bořivoj',
    declared: true,
    fallen: [],
    wounded: [],
    led: [],
    loot: noLoot(),
    pitsFound: [],
    ...extra,
  });
  const home = (): VillageState => {
    return village([
      { ...kin({ id: 1, age: 30, sex: 'male' }), line: true, hasBow: true, quiver: 3 },
      { ...kin({ id: 2, age: 30, sex: 'male' }), line: true, hasBow: true, quiver: 5 },
      { ...kin({ id: 3, age: 30, sex: 'male' }), line: true, hasBow: true },
    ]);
  };

  it('přeživší obránce dostane toulec z boje; plný toulec zruší Person.quiver; padlý nic', () => {
    const v = home();
    applyRaidResult(v, DAY, base({ fallen: [3], quivers: { 1: 12, 2: FULL, 3: 4 } }));
    const q = (id: number): number | undefined => v.people.find((p) => p.id === id)?.quiver;
    expect(q(1)).toBe(12);
    expect(q(2)).toBeUndefined();
    expect(v.people.some((p) => p.id === 3)).toBe(false);
  });

  it('bojiště drží obrana – šípy a luky do zásoby vsi; útočník si je vzal – ves je nedostane', () => {
    const v = home();
    applyRaidResult(v, DAY, base({ field: { arrows: 17, bows: 2 } }));
    expect(v.arms).toMatchObject({ arrows: 17, bows: 2 });
    const w = home();
    applyRaidResult(w, DAY, base({ fallen: [3], bowsTaken: [3] }));
    expect(w.arms?.bows ?? 0).toBe(0);
    expect(w.arms?.arrows ?? 0).toBe(0);
  });

  it('padlý obránce luk do zásoby nenese – ani když mu ho útočník nevzal, ani když zásoba už luky má', () => {
    const v = home();
    v.arms = { bows: 2, arrows: 10 };
    applyRaidResult(v, DAY, base({ fallen: [3], bowsTaken: [3] }));
    expect(v.arms).toEqual({ bows: 2, arrows: 10 });
    applyRaidResult(v, DAY, base({ fallen: [2] }));
    expect(v.arms).toEqual({ bows: 2, arrows: 10 });
  });

  it('zajatý muž rodu o luk i toulec přijde (vezme mu je ten, kdo ho zajal), raněný si je nechá', () => {
    const v = home();
    applyRaidResult(
      v,
      DAY,
      base({ captured: [1], wounded: [2], captorVillageId: 'lhota', campaignId: 'c1' }),
    );
    const p = (id: number): Person => v.people.find((x) => x.id === id)!;
    expect(p(1).away?.kind).toBe('captive');
    expect(p(1).hasBow).toBeUndefined();
    expect(p(1).quiver).toBeUndefined();
    expect(p(2)).toMatchObject({ hasBow: true, quiver: 5 });
  });

  it('hosté z ochrany: přeživší vrátí toulec domů, zajatý o luk přijde', () => {
    const v = home();
    applyGuardLosses(v, DAY, {
      campaignId: 'c1',
      villageId: 'hrad',
      fallen: [],
      wounded: [],
      captured: [3],
      captorVillageId: 'lhota',
      quivers: { 1: 9, 2: FULL, 3: 4 },
    });
    const p = (id: number): Person => v.people.find((x) => x.id === id)!;
    expect(p(1).quiver).toBe(9);
    expect(p(2).quiver).toBeUndefined();
    expect(p(3)).toMatchObject({ away: { kind: 'captive' } });
    expect(p(3).hasBow).toBeUndefined();
    expect(p(3).quiver).toBeUndefined();
  });

  it('návrat tažení: vrácený muž dostane toulec z tažení, kdo v něm není, plný', () => {
    const v = home();
    for (const p of v.people) p.away = { kind: 'campaign', refId: 'c1' } as Person['away'];
    applyCampaignReturn(v, DAY, {
      campaignId: 'c1',
      back: [1, 2, 3],
      wounded: [],
      fallen: [],
      quivers: { 1: 9 },
    });
    expect(v.people.map((p) => p.quiver)).toEqual([9, undefined, undefined]);
  });
});

describe('nájezd tažení: obrana střílí z vlastního toulce a ten se vrací', () => {
  const TARGET: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
  const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
  function knezice(): VillageState {
    const people: Person[] = [
      {
        ...kin({ id: 1, age: 30, sex: 'male', spouse: 2 }, SUMMER),
        line: true,
        hasBow: true,
        quiver: 5,
        arms: { combat: 50, bow: 50, riding: 0 },
      },
      kin({ id: 2, age: 28, sex: 'female', spouse: 1 }, SUMMER),
    ];
    const v = village(people, undefined, { lastDay: SUMMER, storesKg: 1000 });
    v.dwellings[0]!.position = { x: -860, z: 30, rotation: 0 };
    return v;
  }
  const state = knezice();
  const w: CampaignWorld = {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET : MEADOW),
    villageAt: (id) => (id === 'knezice' ? state : null),
  };
  const start = campaign({
    assembly: { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } },
    target: {
      villageId: 'knezice',
      name: 'Kněžice',
      cell: { x: 1, y: 0 },
      pos: { x: -880, z: 30 },
    },
    ambush: true,
    members: [
      { ...member(1, 0, false), line: true, strength: 2, quiver: 10 },
      member(2, 1, false),
      member(3, 1, false),
    ],
  });
  const run = stepCampaign(start, LAUNCH + 6000, SET_OUT, w);
  const body = <K extends VillageEventBody['kind']>(
    villageId: string,
    kind: K,
  ): Extract<VillageEventBody, { kind: K }> => {
    const e = run.villageEvents.find((x) => x.villageId === villageId && x.body.kind === kind);
    if (!e) throw new Error(`chybí ${kind}`);
    return e.body as Extract<VillageEventBody, { kind: K }>;
  };

  it('obránce vystřelil – napadená ves dostane jeho neplný toulec; vojsko ten svůj', () => {
    expect(run.state.phase).toBe('done');
    const { result } = body('knezice', 'raid-result');
    expect(result.quivers?.['1']).toBeDefined();
    expect(result.quivers!['1']!).toBeLessThan(5 + 1);
    const back = body('lhota', 'campaign-return').result;
    expect(back.quivers?.['1']).toBeDefined();
    expect(back.quivers!['1']!).toBeLessThanOrEqual(10);
    // do stavu vsi
    const v = knezice();
    applyRaidResult(v, DAY, result);
    expect(v.people[0]!.quiver).toBe(result.quivers!['1']);
  });

  it('vzdaná ves: luk a šípy vzdaného muže vezme vojsko a doma je dá do zásoby vsi', () => {
    const people: Person[] = [
      { ...kin({ id: 1, age: 30, sex: 'male', spouse: 2 }, SUMMER), hasBow: true, quiver: 8 },
      kin({ id: 2, age: 28, sex: 'female', spouse: 1 }, SUMMER),
      kin({ id: 3, age: 5, sex: 'male', mother: 2, father: 1 }, SUMMER),
    ];
    const weak = village(people, undefined, { lastDay: SUMMER, storesKg: 1000 });
    weak.dwellings[0]!.position = { x: -860, z: 30, rotation: 0 };
    const yielded = stepCampaign(
      campaign({
        assembly: start.assembly,
        target: start.target,
        ambush: true,
      }),
      LAUNCH + 3000,
      SET_OUT,
      { ...w, villageAt: (id) => (id === 'knezice' ? weak : null) },
    );
    const back = yielded.villageEvents.find((e) => e.body.kind === 'campaign-return')!.body;
    if (back.kind !== 'campaign-return') throw new Error('chybí návrat');
    expect(back.result.loot).toMatchObject({ arrows: 8, bows: 1 });
    const v = village([kin({ id: 9, age: 30, sex: 'male' })]);
    applyCampaignReturn(v, DAY, back.result);
    expect(v.arms).toMatchObject({ arrows: 8, bows: 1 });
  });

  it('po kouscích taktů = vcelku', () => {
    let s = start;
    const events = [];
    for (let t = LAUNCH + 700; t < LAUNCH + 6000 + 700 && s.phase !== 'done'; t += 700) {
      const step = stepCampaign(JSON.parse(JSON.stringify(s)), t, SET_OUT, w);
      s = step.state;
      events.push(...step.villageEvents);
    }
    expect(s.phase).toBe('done');
    expect(events.find((e) => e.body.kind === 'raid-result')?.body).toEqual(
      body('knezice', 'raid-result'),
    );
  });
});

describe('nájezd výpravy: vzdaný obránce o luk přijde, bojiště drží výprava', () => {
  const CELL = { x: 1, y: 0 };
  const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
  const T: VillageTarget = {
    kind: 'village',
    villageId: 'knezice',
    name: 'Kněžice',
    cell: CELL,
    pos: { x: -880, z: 30 },
    houseId: 'h2',
  };
  const TARGET: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
  const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
  const knezice = (): VillageState => {
    const people: Person[] = [
      {
        ...kin({ id: 1, age: 30, sex: 'male', spouse: 2 }, SUMMER),
        hasBow: true,
        quiver: 10,
      },
      kin({ id: 2, age: 28, sex: 'female', spouse: 1 }, SUMMER),
      kin({ id: 3, age: 5, sex: 'male', mother: 2, father: 1 }, SUMMER),
    ];
    const v = village(people, undefined, { lastDay: SUMMER, storesKg: 1000 });
    v.dwellings[0]!.position = { x: -860, z: 30, rotation: 0 };
    return v;
  };
  const villages: Record<string, VillageState> = {
    lhota: village(
      [1, 2, 3].map((id) => kin({ id, age: 40, sex: 'male' }, SUMMER)),
      undefined,
      { lastDay: SUMMER },
    ),
    knezice: knezice(),
  };
  const raidWorld: CampaignWorld = {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
  };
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
          line: true as const,
          strength: 1,
          fight: 50,
          foodKg: 5,
          bornDay: SOLDIER_DAY,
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
  const attack: JourneyIntent = {
    tick: LAUNCH + 1,
    seq: 1,
    byPlayer: 'p1',
    body: { kind: 'attack', target: T },
  };
  /** Od útoku do konce výpravy – výsledek nájezdu a kořist, kterou skupina odnesla domů. */
  function raid(start: JourneyState): { result: RaidResult; arrows: number; bows: number } {
    let s = start;
    let result: RaidResult | null = null;
    let arrows = 0;
    let bows = 0;
    for (let i = 0; i < 80000 && !journeyFinished(s); i++) {
      const step = stepJourney(s, s.tick + 1, [attack], raidWorld);
      s = step.state;
      for (const e of step.villageEvents) {
        if (e.body.kind === 'raid-result') result = e.body.result;
        if (e.body.kind === 'campaign-return') {
          arrows += e.body.result.loot?.arrows ?? 0;
          bows += e.body.result.loot?.bows ?? 0;
        }
      }
      if (result && arrows + bows > 0) break;
    }
    if (!result) throw new Error('chybí výsledek nájezdu');
    return { result, arrows, bows };
  }

  it('vzdaný přijde o luk a šípy – výprava je nese domů; obrana nic nedrží', () => {
    const { result, arrows, bows } = raid(journey());
    expect(result.captured).toEqual([1, 2, 3]);
    // vzdaný obránce 1 měl luk s 10 šípy (nebojoval – vzdal se doma): vezme je vítěz
    expect({ arrows, bows }).toEqual({ arrows: 10, bows: 1 });
    expect(result.field).toBeUndefined();
    expect(result.quivers).toBeUndefined();
  });
});
