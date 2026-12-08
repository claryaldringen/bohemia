import { describe, expect, it } from 'vitest';
import {
  dateOfDayIndex,
  msOfTick,
  OFFICIAL_WORLD,
  realTimeOf,
  type WarSceneFighter,
  type WarSceneView,
} from '@bohemia/game';
import { breakoutOf, SCENE_HERD_MAX, sceneWarOf } from '../war-scene-view';

// Válka ve scéně vlastní mapy (war.md – Ve scéně – napojení na hru): odpověď serveru (už po mlze
// války – packages/game `war-scene.test.ts`) se převede na snímek scény beze změny obsahu.

const fighter = (id: string, side: 'attack' | 'defend', x: number): WarSceneFighter => ({
  id,
  side,
  group: 0,
  line: false,
  bow: side === 'defend',
  mounted: false,
  health: 80,
  pos: { x, z: 0 },
  home: { x, z: 5 },
  state: 'fight',
  cooldown: 0,
  aim: null,
  killed: false,
  breachAt: null,
});

/** Cizí muž, jak ho pošle server – bez zdraví. */
const foreign = (id: string, x: number): WarSceneFighter => {
  const man = fighter(id, 'attack', x);
  delete man.health;
  return man;
};

const BASE: Omit<WarSceneView, 'battle' | 'march'> = {
  campaignId: 'c1',
  tick: 40,
  day: 12,
  side: 'defend',
};

describe('sceneWarOf', () => {
  it('bez války nic', () => {
    expect(sceneWarOf(null, OFFICIAL_WORLD)).toBeNull();
    expect(sceneWarOf({ ...BASE, battle: null, march: null }, OFFICIAL_WORLD)).toBeNull();
  });

  it('boj z odpovědi: jen poslaní bojovníci, hradby z odpovědi, bez závoje, padlí do konce dne', () => {
    const wall = {
      fort: 0,
      segment: 1,
      path: [
        { x: 0, z: 0 },
        { x: 10, z: 0 },
      ],
      kind: 'palisade' as const,
      rampart: 0,
    };
    const war = sceneWarOf(
      {
        ...BASE,
        march: null,
        battle: {
          ticks: 40,
          outcome: 'ongoing',
          fighters: [fighter('d:1', 'defend', 10), { ...foreign('a:0', 60), hits: 1 }],
          groups: [{ side: 'defend', id: 0, order: 'attack-all', broken: false }],
          closedGates: ['0:2'],
          breaches: [],
          ladders: [],
          walls: [wall],
        },
      },
      OFFICIAL_WORLD,
    );
    expect(war?.battle?.fighters.map((f) => f.id)).toEqual(['d:1', 'a:0']);
    expect(war?.battle?.fighters[0]).toMatchObject({ health: 80, home: { x: 10, z: 5 } });
    // cizí muž bez zdraví (mlha války) – scéna ho kreslí celého, ránu pozná podle zásahů
    expect(war?.battle?.fighters[1]).toMatchObject({ health: 100, hits: 1 });
    expect(war?.battle?.walls).toEqual([wall]);
    expect(war?.battle?.closedGates).toEqual(['0:2']);
    expect(war?.march).toBeNull();
    // vlastní mapa – bez závoje; cizí mimo dohled server neposlal
    expect(war?.fog).toBeNull();
    expect(war?.dayEndMs).toBe(realTimeOf(dateOfDayIndex(13), OFFICIAL_WORLD));
  });

  it('pochod z odpovědi: hloučky skupin se směrem chůze', () => {
    const war = sceneWarOf(
      {
        ...BASE,
        side: 'attack',
        battle: null,
        march: {
          members: [
            { line: true, mounted: true, wounded: false, group: 0, status: 'active' },
            { line: false, mounted: false, wounded: false, group: 0, status: 'active' },
          ],
          groups: [
            {
              id: 0,
              order: 'attack-all',
              pos: { x: 5, z: 5 },
              arrived: false,
              heading: { x: 1, z: 0 },
            },
          ],
        },
      },
      OFFICIAL_WORLD,
    );
    expect(war?.battle).toBeNull();
    expect(war?.march?.members).toHaveLength(2);
    // takt snímku – plynulý pochod mezi dvěma dotazy
    expect(war?.march?.tick).toBe(BASE.tick);
    expect(war?.march?.groups[0]).toEqual({
      id: 0,
      order: 'attack-all',
      pos: { x: 5, z: 5 },
      arrived: false,
      heading: { x: 1, z: 0 },
    });
  });
});

describe('kryt, vzdaní a „Probít se“ (fortifications.md – Obrana bez násobku 3)', () => {
  const battle = (fighters: WarSceneFighter[]): WarSceneView['battle'] => ({
    ticks: 40,
    outcome: 'ongoing',
    fighters,
    groups: [],
    closedGates: [],
    breaches: [],
    ladders: [],
    walls: [],
  });

  it('kryjící se a vzdaný jdou do scény, jak je server poslal', () => {
    const war = sceneWarOf(
      {
        ...BASE,
        march: null,
        battle: battle([
          { ...fighter('d:1', 'defend', 10), cover: true, onWall: true },
          { ...fighter('d:2', 'defend', 12), state: 'fled', surrendered: true },
          fighter('d:3', 'defend', 14),
        ]),
      },
      OFFICIAL_WORLD,
    );
    const men = war!.battle!.fighters;
    expect(men[0]).toMatchObject({ cover: true, onWall: true });
    expect(men[1]).toMatchObject({ state: 'fled', surrendered: true });
    expect(men[2]).not.toHaveProperty('cover');
    expect(men[2]).not.toHaveProperty('surrendered');
  });

  it('tlačítko jen obránci s opevněním s branou; důvod česky', () => {
    const view: WarSceneView = { ...BASE, march: null, battle: battle([]) };
    expect(breakoutOf(null)).toBeNull();
    expect(breakoutOf(view)).toBeNull();
    expect(breakoutOf({ ...view, breakout: { blocked: null } })).toEqual({ denied: null });
    expect(breakoutOf({ ...view, breakout: { blocked: 'undefended' } })).toEqual({
      denied: 'Nikdo nebrání hradbu.',
    });
    expect(breakoutOf({ ...view, breakout: { blocked: 'over' } })).toEqual({
      denied: 'Boj neběží.',
    });
    expect(breakoutOf({ ...view, side: 'attack', breakout: { blocked: null } })).toBeNull();
  });
});

describe('napadená ves ve scéně – útěk, stádo, padlí (war.md – Ve scéně)', () => {
  const march: WarSceneView['march'] = {
    members: [{ line: false, mounted: false, wounded: false, group: 3, status: 'active' }],
    groups: [
      {
        id: 3,
        order: 'follow-leader',
        pos: { x: 50, z: 7 },
        arrived: false,
        heading: { x: 0, z: 1 },
      },
    ],
  };

  it('útěk do lesa: lidé od domů k okraji lesa své skupiny domů, od taktu útěku, dobytek', () => {
    const flight: WarSceneView['flight'] = {
      startTick: 30,
      forests: [
        { x: 0, z: 100 },
        { x: 200, z: 100 },
      ],
      people: [
        { id: 11, home: { x: 0, z: 0 }, kind: 'woman', child: false, carries: true, forest: 0 },
        { id: 12, home: { x: 0, z: 0 }, kind: 'man', child: true, carries: false, forest: 0 },
        { id: 21, home: { x: 200, z: 0 }, kind: 'man', child: false, carries: true, forest: 1 },
      ],
      herd: 80,
    };
    const war = sceneWarOf({ ...BASE, battle: null, march, flight }, OFFICIAL_WORLD)!;
    expect(war.flight?.startMs).toBe(msOfTick(30, OFFICIAL_WORLD));
    expect(war.flight?.walks.map((w) => [w.id, w.kind, w.child, w.clip])).toEqual([
      [11, 'woman', false, 'carry'],
      [12, 'man', true, 'walk'],
      [21, 'man', false, 'carry'],
    ]);
    // každý k okraji lesa své skupiny domů (rozptyl do 9 m)
    const to = war.flight!.walks.map((w) => Math.abs(Math.round(w.to.x / 100)));
    expect(to).toEqual([0, 0, 2]);
    expect(war.flight?.herd).toBe(SCENE_HERD_MAX);
    // starší stav bez taktu útěku – lidé už jsou v lese, nic se nekreslí
    const old = sceneWarOf(
      { ...BASE, battle: null, march, flight: { ...flight, startTick: null } },
      OFFICIAL_WORLD,
    )!;
    expect(old.flight).toBeNull();
  });

  it('odehnané stádo jde za skupinou, se kterou ho vedou; bez stáda nic', () => {
    expect(sceneWarOf({ ...BASE, battle: null, march }, OFFICIAL_WORLD)?.herd).toBeNull();
    const war = sceneWarOf(
      { ...BASE, battle: null, march: { ...march, herd: { group: 3, count: 7 } } },
      OFFICIAL_WORLD,
    );
    expect(war?.herd).toEqual({ lead: { x: 50, z: 7 }, heading: { x: 0, z: 1 }, count: 7 });
    expect(war?.flight).toBeNull();
  });

  it('rozhodnutý boj s padlými vedle pochodu – padlí do konce herního dne', () => {
    const dead = { ...fighter('d:1', 'defend', 10), state: 'down' as const, killed: true };
    const war = sceneWarOf(
      {
        ...BASE,
        march,
        battle: {
          ticks: 90,
          outcome: 'attackers',
          fighters: [dead],
          groups: [],
          closedGates: [],
          breaches: [],
          ladders: [],
          walls: [],
        },
      },
      OFFICIAL_WORLD,
    )!;
    expect(war.battle?.fighters.map((f) => [f.id, f.state, f.killed])).toEqual([
      ['d:1', 'down', true],
    ]);
    expect(war.march?.members).toHaveLength(1);
    expect(war.dayEndMs).toBe(realTimeOf(dateOfDayIndex(BASE.day + 1), OFFICIAL_WORLD));
  });
});

describe('průvod uprchlíků a posel ve scéně (Ú14)', () => {
  const refugees: NonNullable<WarSceneView['refugeMarch']> = [
    {
      refId: 'c1:a1',
      own: true,
      mode: 'all',
      pos: { x: 120, z: -40 },
      heading: { x: 1, z: 0 },
      moving: true,
      people: [
        { kind: 'man', child: false, carries: true },
        { kind: 'woman', child: true, carries: false },
      ],
      herd: 40,
      carts: 1,
    },
  ];
  const messengers: NonNullable<WarSceneView['messengers']> = [
    { refId: 'c1:a2', own: true, pos: { x: 0, z: 300 }, heading: { x: 0, z: 1 }, mounted: false },
  ];

  it('scéna se zapne i bez boje a pochodu – lidé, stádo nejvýš SCENE_HERD_MAX, posel, takt', () => {
    const war = sceneWarOf(
      { ...BASE, battle: null, march: null, refugeMarch: refugees, messengers },
      OFFICIAL_WORLD,
    )!;
    expect(war.battle).toBeNull();
    expect(war.march).toBeNull();
    expect(war.alarm).toEqual({
      tick: BASE.tick,
      refugees: [
        {
          key: 'c1:a1',
          mode: 'all',
          pos: { x: 120, z: -40 },
          heading: { x: 1, z: 0 },
          people: refugees[0]!.people,
          herd: SCENE_HERD_MAX,
          moving: true,
        },
      ],
      messengers: [
        { key: 'c1:a2', pos: { x: 0, z: 300 }, heading: { x: 0, z: 1 }, mounted: false },
      ],
    });
  });

  it('bez průvodu, posla, boje i pochodu nic', () => {
    expect(sceneWarOf({ ...BASE, battle: null, march: null }, OFFICIAL_WORLD)).toBeNull();
    expect(
      sceneWarOf({ ...BASE, battle: null, march: null, refugeMarch: [] }, OFFICIAL_WORLD),
    ).toBeNull();
  });
});
