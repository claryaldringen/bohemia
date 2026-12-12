import { describe, expect, it } from 'vitest';
import type { NewVillageEvent, VillageEventBody } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Dwelling, Person, VillageState } from '../../village/types';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { npcLedRefusal } from '../journey-npc';
import type { JourneyCommand, JourneyIntent, JourneyState, VillageTarget } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { hoursPerTick, msOfTick } from '../ticks';
import { land, palisade } from './battle-fixtures';
import { flat, LAUNCH, SUMMER, world as clock } from './war-fixtures';

// NPC útoky jako skupina s NPC velitelem (groups.md – body 12d a 13; plán 2026-12-06-groups –
// Úloha B7): skupinu s `npcLead` vede NPC velitel – na ves útočí jako tažení vedené NPC (napadne
// nejslabší skupinu obránců při 1,5násobné přesile, silné opevnění obejde k nejrychlejšímu místu
// prolomení, nebo vezme jen, co je venku, slabší se obrátí), obrátí se při bodu zlomu, ztrátě půlky
// lidí, plné nosnosti a jídle jen na cestu domů; hráč mu dává rozkazy jen celé skupině (Jdi, Útok,
// Stráž, Domů), rozkaz části skupiny se zahodí.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
const FOOD = 5;

const man = (id: number, home?: number): Person =>
  kin({ id, age: 30, sex: 'male', ...(home === undefined ? {} : { home }) }, SUMMER);
const house = (id: number, x: number, z = 0): Dwelling => ({
  id,
  type: 'zemnice',
  builtDay: 0,
  condition: 1,
  position: { x, z, rotation: 0 },
});

/**
 * Kněžice: dva muži a žena u domu u cíle, bez lesa – proti přesile (víc než 1,5× mužů) se vzdají,
 * jinak se brání (groups.md, řádek 53).
 */
function knezice(): VillageState {
  return village(
    [man(1, 1), man(2, 1), kin({ id: 3, age: 28, sex: 'female', home: 1 }, SUMMER)],
    [house(1, -860, 30)],
    { lastDay: SUMMER, storesKg: 400 },
  );
}

/**
 * Hrádek: pět mužů a žena v domě 70 m od středu palisády s bránou (útočiště), zásoby a dobytek;
 * `closed` – brána zavřená hráčem (fortifications.md – Kdo zavírá bránu).
 */
function hradek(closed = false): VillageState {
  return village(
    [1, 2, 3, 4, 5]
      .map((id) => man(id, 1))
      .concat(kin({ id: 6, age: 25, sex: 'female', home: 1 }, SUMMER)),
    [house(1, 70)],
    {
      lastDay: SUMMER,
      storesKg: 500,
      livestock: {
        herds: { sheep: 10, goat: 4, pig: 2, cow: 3 },
        young: { sheep: 2, goat: 0, pig: 0, cow: 1 },
      },
      fortifications: [palisade(true, closed)],
    },
  );
}

const KNEZICE: VillageTarget = {
  kind: 'village',
  villageId: 'knezice',
  name: 'Kněžice',
  cell: CELL,
  pos: { x: -880, z: 30 },
  houseId: 'h2',
};
const HRADEK: VillageTarget = {
  kind: 'village',
  villageId: 'hradek',
  name: 'Hrádek',
  cell: CELL,
  pos: { x: -200, z: 0 },
  houseId: 'h2',
};

function worldOf(
  target: string,
  map: CampaignMap,
  state: VillageState,
  men: number,
  lhota?: VillageState,
): CampaignWorld {
  const villages: Record<string, VillageState> = {
    lhota:
      lhota ??
      village(
        Array.from({ length: men }, (_, i) => man(i + 1)),
        undefined,
        { lastDay: SUMMER },
      ),
    [target]: state,
  };
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? map : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
  };
}

const KNEZICE_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };

/**
 * Výprava `j1` – lidé 1…`men` Lhoty (každý s jídlem `food`) stojí na mapě cíle v místě `at`; jejich
 * skupinu vede NPC velitel Přemysl (člověk 1). `npc` false – běžná skupina hráče.
 */
function journey(men: number, at: { x: number; z: number }, npc = true, food = FOOD): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: Array.from({ length: men }, (_, i) => ({
        ref: { villageId: 'lhota', personId: i + 1 },
        lord: i === 0,
        strength: 1,
        fight: 50,
        foodKg: food,
        name: i === 0 ? 'Přemysl' : `Muž ${i + 1}`,
        bornDay: SUMMER - 30 * 365,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  for (const g of s.groups) {
    g.cell = { ...CELL };
    g.pos = { ...at };
    g.goal = null;
    g.arrived = true;
  }
  if (npc) s.parties[0]!.npcLead = { personId: 1 };
  return s;
}

function command(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
}

/** Takt po taktu (po kouscích `chunk`), dokud platí `going`, nejvýš do taktu `until`. */
function run(
  start: JourneyState,
  intents: readonly JourneyIntent[],
  w: CampaignWorld,
  until: number,
  going: (r: Run) => boolean = () => true,
  chunk = 1,
): Run {
  const r: Run = { state: start, events: [] };
  while (r.state.tick < until && !journeyFinished(r.state) && going(r)) {
    const step = stepJourney(r.state, Math.min(until, r.state.tick + chunk), intents, w);
    expect(step.waiting).toBeNull();
    r.events.push(...step.villageEvents);
    r.state = step.state;
  }
  return r;
}

const resultOf = (
  r: Run,
  villageId: string,
): Extract<VillageEventBody, { kind: 'raid-result' }>['result'] | null => {
  const body = r.events.find(
    (e) => e.villageId === villageId && e.body.kind === 'raid-result',
  )?.body;
  return body?.kind === 'raid-result' ? body.result : null;
};
const noResult =
  (villageId: string) =>
  (r: Run): boolean =>
    resultOf(r, villageId) === null;

const ATTACK_KNEZICE = command(LAUNCH + 1, 1, { kind: 'attack', target: KNEZICE });
const END = LAUNCH + 3000;

describe('NPC skupina útočí na ves jako tažení vedené NPC (groups.md, bod 13)', () => {
  // 5 × 0,4 = 2 ≥ 1,5 × (2 × 0,4 + 0,1)
  const w = worldOf('knezice', KNEZICE_MAP, knezice(), 5);
  const start = journey(5, { x: -580, z: 30 });
  const whole = run(start, [ATTACK_KNEZICE], w, END, noResult('knezice'));

  it('napadne slabší ves a vyhraje – v boji řídí svého muže (velitel nájezdu), pak skupina stojí', () => {
    const result = resultOf(whole, 'knezice');
    expect(result).not.toBeNull();
    // padlí, ranění a vzdaní (groups.md, řádek 43)
    const r = result!;
    expect(
      r.fallen.length + r.wounded.length + (r.captured?.length ?? 0) + r.led.length,
    ).toBeGreaterThan(0);
    // nájezd skončil, skupina stojí na mapě cíle a NPC velitel ji vede dál
    expect(whole.state.raids).toBeUndefined();
    const party = whole.state.parties[0]!;
    expect(party.phase).toBe('out');
    expect(party.npcLead).toEqual({ personId: 1 });
  });

  it('velitel nájezdu je člověk NPC velitele, NPC ho v boji řídí', () => {
    // dva muži bez lesa proti třem: ves nemá 1,5× sílu, bez přesily se ale brání (groups.md,
    // řádek 53); 3 × 0,4 ≥ 1,5 × 2 × 0,4 – NPC zaútočí
    const two = village([man(1, 1), man(2, 1)], [house(1, -860, 30)], {
      lastDay: SUMMER,
      storesKg: 400,
    });
    const w3 = worldOf('knezice', KNEZICE_MAP, two, 3);
    const mid = run(
      journey(3, { x: -580, z: 30 }),
      [ATTACK_KNEZICE],
      w3,
      END,
      (r) => !r.state.raids?.[0]?.battle,
    );
    const raid = mid.state.raids?.[0];
    expect(raid?.battle).toBeDefined();
    const after = run(mid.state, [], w3, mid.state.tick + 3);
    const b = after.state.raids?.[0]?.battle;
    expect(b?.commander).toBe('a:0');
    expect(b?.fighters.find((f) => f.id === 'a:0')?.controlled).toBe(true);
  });

  it('po kouscích 1 / 7 / 100 taktů = vcelku', () => {
    const until = whole.state.tick;
    for (const chunk of [7, 100]) {
      const parts = run(start, [ATTACK_KNEZICE], w, until, () => true, chunk);
      expect(JSON.stringify(parts.state)).toBe(JSON.stringify(whole.state));
      expect(JSON.stringify(parts.events)).toBe(JSON.stringify(whole.events));
    }
  });

  it('slabší skupina (pod 1,5 × obránci) bez opevnění se obrátí domů bez boje', () => {
    const weak = worldOf('knezice', KNEZICE_MAP, knezice(), 2);
    let opened: number | null = null;
    const r = run(journey(2, { x: -580, z: 30 }), [ATTACK_KNEZICE], weak, END, (x) => {
      opened ??= x.state.raids?.[0]?.battle?.openTick ?? null;
      return x.state.parties.every((p) => p.phase !== 'returning');
    });
    const party = r.state.parties[0]!;
    expect(party.phase).toBe('returning');
    expect(party.attack).toBeUndefined();
    expect(r.state.raids).toBeUndefined();
    // obrátí se hned, jak obránce uvidí – žádný boj muž na muže
    expect(opened).not.toBeNull();
    expect(r.state.tick - opened!).toBeLessThan(5);
    expect(r.state.members.every((m) => m.status === 'active' && !m.wounded)).toBe(true);
  });

  it('běžná skupina hráče (bez NPC velitele) se neobrátí – bojuje', () => {
    const weak = worldOf('knezice', KNEZICE_MAP, knezice(), 2);
    const r = run(
      journey(2, { x: -580, z: 30 }, false),
      [ATTACK_KNEZICE],
      weak,
      END,
      (x) => !x.state.raids?.[0]?.battle,
    );
    expect(r.state.raids?.[0]?.battle?.outcome).toBe('ongoing');
    expect(r.state.parties[0]!.phase).toBe('out');
  });
});

describe('NPC velitel u hradby přes skupinu (plán hradeb, Úloha 20)', () => {
  const ATTACK_HRADEK = command(LAUNCH + 1, 1, { kind: 'attack', target: HRADEK });

  // 5 × 0,4 = 2 < 1,5 × (5 × 0,4 + 0,1) – všichni obránci za palisádou
  it('silná ves za palisádou: nenapadne a vezme jen, co je venku', () => {
    const w = worldOf(
      'hradek',
      { landscape: land(), obstacles: null, villageIds: ['hradek'] },
      hradek(),
      5,
    );
    const r = run(journey(5, { x: -500, z: 0 }), [ATTACK_HRADEK], w, END, noResult('hradek'));
    const result = resultOf(r, 'hradek');
    expect(result).not.toBeNull();
    expect(result!.fallen).toEqual([]);
    expect(result!.wounded).toEqual([]);
    expect(Object.values(result!.loot.livestock).every((n) => n === 0)).toBe(true);
  });

  // 9 × 0,4 = 3,6 ≥ 1,5 × 2,1; les jižně od palisády (žebříky) – brána se prosekne nejrychleji
  it(
    'silnější skupina obejde hradbu k bráně, prosekne ji, pošle lidi dovnitř a vyhraje',
    { timeout: 60_000 },
    () => {
      const w = worldOf(
        'hradek',
        { landscape: land((_tx, ty) => ty < 61), obstacles: null, villageIds: ['hradek'] },
        hradek(true),
        9,
      );
      let last: JourneyState | null = null;
      const r = run(journey(9, { x: -500, z: 0 }), [ATTACK_HRADEK], w, END, (x) => {
        if (x.state.raids?.[0]?.battle) last = x.state;
        return noResult('hradek')(x);
      });
      expect(resultOf(r, 'hradek')).not.toBeNull();
      const b = (last as JourneyState | null)?.raids?.[0]?.battle;
      const gate = b?.breaches.find((x) => x.spot === 'gate');
      expect(gate?.method).toBe('cut');
      expect(b?.plundered).toBeUndefined();
      expect(b?.groups.some((g) => g.side === 'attack' && g.order === 'attack-all')).toBe(true);
    },
  );
});

describe('Obrat NPC velitele mimo nájezd', () => {
  const w = worldOf('knezice', KNEZICE_MAP, knezice(), 3);

  it('jídla jen na cestu domů → skupina jde domů; běžná skupina stojí', () => {
    const hungry = run(journey(3, { x: -580, z: 30 }, true, 0.5), [], w, LAUNCH + 2);
    expect(hungry.state.parties[0]!.phase).toBe('returning');
    const fed = run(journey(3, { x: -580, z: 30 }), [], w, LAUNCH + 2);
    expect(fed.state.parties[0]!.phase).toBe('out');
    const player = run(journey(3, { x: -580, z: 30 }, false, 0.5), [], w, LAUNCH + 2);
    expect(player.state.parties[0]!.phase).toBe('out');
  });

  it('padlý NPC velitel bez dědice ve skupině → skupina stojí a po 3 dnech jde domů', () => {
    const s = journey(3, { x: -580, z: 30 });
    s.members[0]!.status = 'fallen';
    const early = run(s, [], w, LAUNCH + 2);
    const p = early.state.parties.find((x) => x.npcLead)!;
    expect(p.phase).toBe('out');
    expect(p.npcLeaderless).toBe(true);
    const wait = Math.round((3 * 24) / hoursPerTick(clock));
    const before = run(early.state, [], w, LAUNCH + wait - 2, () => true, 50);
    expect(before.state.parties.find((x) => x.npcLead)?.phase).toBe('out');
    const after = run(before.state, [], w, LAUNCH + wait + 10, () => true, 50);
    expect(after.state.parties.find((x) => x.npcLead)?.phase).toBe('returning');
  });

  describe('dědic padlého velitele (groups.md – Padne-li velitel)', () => {
    /** Lhota: Přemysl (1, rod), jeho syn (2, rod, hlavní manželka) a vesničan 3. */
    const lhotaWithHeir = (): VillageState => {
      const s = village(
        [man(1), kin({ id: 2, age: 10, sex: 'male', father: 1 }, SUMMER), man(3)],
        undefined,
        { lastDay: SUMMER },
      );
      s.people[0]!.line = true;
      s.people[1]!.line = true;
      s.people[1]!.mainWifeSon = true;
      s.people[1]!.bornDay = SUMMER - 20 * 365;
      return s;
    };
    const w2 = worldOf('knezice', KNEZICE_MAP, knezice(), 3, lhotaWithHeir());

    it('dědic ve skupině převezme velení a skupina plní rozkaz', () => {
      const s = journey(3, { x: -580, z: 30 });
      s.members[0]!.status = 'fallen';
      const GO = { kind: 'go' as const, pos: { x: -300, z: 0 } };
      const r = run(
        s,
        [command(LAUNCH + 3, 1, { kind: 'order', order: GO, people: [2, 3] })],
        w2,
        LAUNCH + 4,
      );
      const p = r.state.parties.find((x) => x.npcLead)!;
      expect(p.npcLead).toEqual({ personId: 2 });
      expect(p.npcLeaderless).toBeUndefined();
      expect(p.phase).toBe('out');
      expect(r.state.groups[0]!.goal?.pos).toEqual(GO.pos);
    });

    it('dědic není ve skupině (jiná skupina) → skupina stojí bez velitele a rozkaz se odmítne', () => {
      const s = journey(3, { x: -580, z: 30 });
      s.members[0]!.status = 'fallen';
      s.groups.push({ ...structuredClone(s.groups[0]!), id: 50, party: 51 });
      s.parties.push({ id: 51, phase: 'out', arrivedTick: s.tick });
      s.members[1]!.group = 50;
      const GO = { kind: 'go' as const, pos: { x: -300, z: 0 } };
      const r = run(
        s,
        [command(LAUNCH + 3, 1, { kind: 'order', order: GO, people: [3] })],
        w2,
        LAUNCH + 4,
      );
      expect(r.state.parties.find((x) => x.npcLead)?.npcLeaderless).toBe(true);
      expect(r.state.groups.find((g) => g.party !== 51)?.goal).toBeNull();
    });

    it('nájezd s padlým velitelem – velení převezme dědic', () => {
      const w3 = worldOf('knezice', KNEZICE_MAP, knezice(), 5, lhotaWithHeir());
      const s = journey(5, { x: -580, z: 30 });
      const first = run(s, [ATTACK_KNEZICE], w3, END, (x) => !(x.state.raids ?? []).length);
      expect(first.state.raids?.length).toBeGreaterThan(0);
      first.state.members[0]!.status = 'fallen';
      const r = run(first.state, [], w3, first.state.tick + 3);
      expect(r.state.parties.find((x) => x.npcLead)?.npcLead).toEqual({ personId: 2 });
    });
  });
});

describe('Rozkazy hráče skupině s NPC velitelem (groups.md, bod 12d)', () => {
  const w = worldOf('knezice', KNEZICE_MAP, knezice(), 3);
  const GO = { kind: 'go' as const, pos: { x: -300, z: 0 } };

  it('rozkaz části skupiny se zahodí, Osedlat i celé skupině – „Vede je Přemysl.“', () => {
    const s = journey(3, { x: -580, z: 30 });
    expect(npcLedRefusal(s, 'order', [2])).toBe('Přemysl');
    expect(npcLedRefusal(s, 'order', [1, 2, 3])).toBeNull();
    expect(npcLedRefusal(s, 'attack', [1, 2, 3])).toBeNull();
    expect(npcLedRefusal(s, 'patrol', [1, 2, 3])).toBeNull();
    expect(npcLedRefusal(s, 'saddle', [1, 2, 3])).toBe('Přemysl');
    expect(npcLedRefusal(s, 'surrender', [1, 2, 3])).toBe('Přemysl');
    expect(npcLedRefusal(s, 'order', [7])).toBeNull();
    const r = run(
      s,
      [command(LAUNCH + 1, 1, { kind: 'order', order: GO, people: [2] })],
      w,
      LAUNCH + 2,
    );
    expect(r.state.parties).toHaveLength(1);
    expect(r.state.groups.every((g) => g.goal === null)).toBe(true);
  });

  it('rozkaz celé skupině platí a skupina si NPC velitele nechá', () => {
    const s = journey(3, { x: -580, z: 30 });
    const r = run(
      s,
      [command(LAUNCH + 1, 1, { kind: 'order', order: GO, people: [1, 2, 3] })],
      w,
      LAUNCH + 2,
    );
    expect(r.state.parties).toHaveLength(1);
    expect(r.state.parties[0]!.npcLead).toEqual({ personId: 1 });
    expect(r.state.groups[0]!.goal?.pos).toEqual(GO.pos);
  });

  it('výběr celé NPC skupiny s dalšími lidmi – NPC skupina jde zvlášť a vede ji dál NPC', () => {
    const s = journey(3, { x: -580, z: 30 });
    // člověk 3 je v jiné skupině hráče (bez NPC velitele)
    s.groups.push({ ...structuredClone(s.groups[0]!), id: 50, party: 51 });
    s.parties.push({ id: 51, phase: 'out', arrivedTick: s.tick });
    s.members[2]!.group = 50;
    const r = run(
      s,
      [command(LAUNCH + 1, 1, { kind: 'order', order: GO, people: [1, 2, 3] })],
      w,
      LAUNCH + 2,
    );
    const npc = r.state.parties.filter((p) => p.npcLead);
    expect(npc).toHaveLength(1);
    const npcGroups = new Set(
      r.state.groups.filter((g) => g.party === npc[0]!.id).map((g) => g.id),
    );
    const led = r.state.members.filter((m) => npcGroups.has(m.group)).map((m) => m.ref.personId);
    expect(led.sort()).toEqual([1, 2]);
    expect(r.state.groups.every((g) => g.goal !== null)).toBe(true);
  });
});
