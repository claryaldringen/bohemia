import { describe, expect, it } from 'vitest';
import type { NewVillageEvent, VillageEventBody } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { CARTS } from '../../village/rules';
import type { Person, VillageState } from '../../village/types';
import type { CampaignAttack, CampaignMap, CampaignWorld } from '../war-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type { TickOut } from '../tick-context';
import { isRaidRunning, openRaidAt, raidHostOf, raidYielded } from '../journey-raid';
import { allHome as allHomeOf, turnHome } from '../journey-parties';
import type {
  BuildingTarget,
  JourneyCommand,
  JourneyIntent,
  JourneyState,
  JourneyStep,
  VillageTarget,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { WAR } from '../rules-war';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './war-fixtures';

// Útok skupiny výpravy na ves (groups.md – body 1, 2, 4, 10 a 15; plán 2026-12-06-groups – Úloha B4):
// skupina dojde k cizí vsi a nájezd jde jako u tažení (`raidTick` nad `raidHostOf`) – kořist do
// nosnosti lidí a vozů, dobytek po svých, vzdaní jsou zajatci výpravy (plán
// 2026-12-08-captives-forest-herds – Úloha 5; starší bod s volbou Pobít / Odvést / Nechat po staru),
// válka prvním útokem, `raid-day` napadené vsi; uloupené jídlo se jí a domů jde s hloučkem.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const TARGET_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
const T: VillageTarget = {
  kind: 'village',
  villageId: 'knezice',
  name: 'Kněžice',
  cell: CELL,
  pos: { x: -880, z: 30 },
  houseId: 'h2',
};
/** Kolik jídla nese každý (kg) – nosnost kořisti 25 − 5 = 20 kg na člověka. */
const FOOD = 5;

const man = (id: number, age = 30): Person => kin({ id, age, sex: 'male' }, SUMMER);

/** Kněžice: rodina (muž, žena, dítě), zásoby a ovce; při přesile se vzdají (jako tažení). */
function knezice(): VillageState {
  const people = [
    kin({ id: 1, age: 30, sex: 'male', spouse: 2 }, SUMMER),
    kin({ id: 2, age: 28, sex: 'female', spouse: 1 }, SUMMER),
    kin({ id: 3, age: 5, sex: 'male', mother: 2, father: 1 }, SUMMER),
  ];
  const v = village(people, undefined, {
    lastDay: SUMMER,
    storesKg: 1000,
    livestock: {
      herds: { sheep: 6, goat: 0, pig: 0, cow: 0 },
      young: { sheep: 0, goat: 0, pig: 0, cow: 0 },
    },
  });
  v.dwellings[0]!.position = { x: -860, z: 30, rotation: 0 };
  return v;
}

const VILLAGES: Record<string, VillageState> = {
  lhota: village([man(1, 40), man(2), man(3)], undefined, { lastDay: SUMMER }),
  knezice: knezice(),
};

const raidWorld: CampaignWorld = {
  clock,
  landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET_MAP : MEADOW),
  villageAt: (id) => VILLAGES[id] ?? null,
  villageGone: (id) => !(id in VILLAGES),
  grids: new MarchGridMemo(),
};

/** Výprava `j1` (lidé 1–3 Lhoty, každý s 5 kg jídla) stojí na mapě Kněžic 300 m od vsi. */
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
        foodKg: FOOD,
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

/** Po taktu, dokud platí `going` (nejvýš `max` taktů). */
function stepWhile(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  going: (s: JourneyState) => boolean,
  max = 6000,
): Run {
  let current = state;
  const events: NewVillageEvent[] = [];
  const attacks: CampaignAttack[] = [];
  for (let i = 0; i < max && going(current) && !journeyFinished(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, raidWorld);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    attacks.push(...(step.attacks ?? []));
    current = step.state;
  }
  return { state: current, events, attacks };
}

/** Od útoku po konec nájezdu (výsledek do napadené vsi). */
function raid(intents: readonly JourneyIntent[], start = journey()): Run {
  let done = false;
  const run: Run = { state: start, events: [], attacks: [] };
  while (!done) {
    const part = stepWhile(run.state, intents, () => true, 1);
    run.state = part.state;
    run.events.push(...part.events);
    run.attacks.push(...part.attacks);
    done = part.events.some((e) => e.body.kind === 'raid-result') || run.state.tick > LAUNCH + 6000;
  }
  return run;
}

/**
 * Starší bod (Review Focus 5 plánu 2026-12-09-house-plunder): nájezd otevřený před Úlohou 4 – bez
 * `plunder`, kořist jídla ze zásob vsi naráz. Skupina stojí u vsi a nájezd už běží.
 */
function legacyRaid(start = journey()): Run {
  const s = structuredClone(start);
  const p = s.parties[0]!;
  p.attack = { ...T };
  for (const g of s.groups) g.pos = { ...T.pos };
  const out: TickOut = { events: [], notices: [] };
  openRaidAt(s, p, T, s.tick, out);
  delete s.raids![0]!.plunder;
  const run = raid([], s);
  run.attacks.unshift(...(out.attacks ?? []));
  return run;
}

const bodies = (run: Run, villageId: string, kind: VillageEventBody['kind']): VillageEventBody[] =>
  run.events.filter((e) => e.villageId === villageId && e.body.kind === kind).map((e) => e.body);

function resultOf(run: Run): Extract<VillageEventBody, { kind: 'raid-result' }>['result'] {
  const [body] = bodies(run, 'knezice', 'raid-result');
  if (body?.kind !== 'raid-result') throw new Error('chybí výsledek nájezdu');
  return body.result;
}

const lootKg = (s: JourneyState): number =>
  s.members.reduce((sum, m) => sum + (m.lootKg ?? 0), 0) +
  (s.carts ?? []).reduce((sum, c) => sum + (c.lootKg ?? 0), 0);

describe('Útok skupiny na ves', () => {
  const won = raid([ATTACK]);
  /** Starší nájezd bez `plunder` – kořist jídla ze zásob vsi. */
  const old = legacyRaid();

  it('skupina dojde k vsi, nájezd jako u tažení: vzdaní jsou zajatci výpravy, válka prvním útokem', () => {
    expect(won.attacks[0]).toEqual({
      defenderHouseId: 'h2',
      defenderVillageId: expect.any(String),
      day: expect.any(Number),
    });
    const r = resultOf(won);
    expect(r).toMatchObject({ from: 'Lhota', target: 'Kněžice', declared: true });
    expect(r.led).toEqual([]);
    expect(r.captured).toEqual([1, 2, 3]);
    expect(r.captorVillageId).toBeUndefined();
    expect(r.loot.livestock.sheep).toBe(6);
    const key = (id: number): string => `journey:j1:knezice:${id}`;
    const captives = won.state.members.filter((m) => m.captive !== undefined);
    expect(
      captives.map((m) => [
        m.ref.villageId,
        m.ref.personId,
        m.captive!.captorVillageId,
        m.captive!.prisonerId,
      ]),
    ).toEqual([1, 2, 3].map((id) => ['knezice', id, 'lhota', key(id)]));
    expect(captives[0]!.captive!.home).toMatchObject({
      villageId: 'knezice',
      houseId: 'h2',
      home: { villageId: 'knezice', cell: CELL, pos: T.pos },
    });
    // stojí u vsi ve vlastní skupině – čekají jako každý bez rozkazu
    const party = won.state.groups.find((g) => g.id === captives[0]!.group)!.party;
    expect(party).not.toBe(won.state.parties[0]!.id);
    expect(bodies(won, 'knezice', 'captives-taken')).toEqual([
      {
        kind: 'captives-taken',
        captorVillageId: 'lhota',
        taken: [1, 2, 3].map((id) => ({ prisonerId: key(id), personId: id })),
      },
    ]);
    expect(won.state.raids).toBeUndefined();
    expect(won.state.parties[0]!.attack).toBeUndefined();
  });

  it('nový nájezd nebere jídlo ze zásob vsi – jídlo je v domech (groups.md, řádky 58–64)', () => {
    const r = resultOf(won);
    expect([r.loot.grainKg, r.loot.legumesKg, r.loot.meatKg, r.loot.cheeseKg]).toEqual([
      0, 0, 0, 0,
    ]);
    expect(r.loot.livestock.sheep).toBe(6);
    expect(lootKg(won.state)).toBe(0);
    expect(won.state.lootFood).toBeUndefined();
    // co lidé odnesli při útěku, si výprava pamatuje (tady se vzdali – nic)
    expect(won.state.keptGrain).toEqual({ knezice: 0 });
  });

  it('starší nájezd: kořist do nosnosti lidí (25 kg − jídlo), dobytek jde po svých, odvedení nejsou', () => {
    const r = resultOf(old);
    const food = r.loot.grainKg + r.loot.legumesKg + r.loot.meatKg + r.loot.cheeseKg;
    const eaten = old.state.members.reduce((sum, m) => sum + (m.foodKg ?? 0), 0);
    expect(food).toBeLessThanOrEqual(3 * WAR.carryKg.man - eaten + 1e-6);
    expect(food).toBeGreaterThan(3 * (WAR.carryKg.man - FOOD) - 20);
    expect(lootKg(old.state)).toBeCloseTo(food, 6);
    expect(old.state.keptGrain).toBeUndefined();
    for (const m of old.state.members) {
      expect((m.foodKg ?? 0) + (m.lootKg ?? 0)).toBeLessThanOrEqual(WAR.carryKg.man + 1e-9);
    }
    // dobytek jsou kusy v hloučku prvního nosiče, ze vsi Kněžice (Úloha 13 plánu zajetí)
    const sheep = old.state.animals ?? [];
    expect(sheep).toHaveLength(6);
    expect(sheep.every((a) => a.species === 'sheep' && a.villageId === 'knezice')).toBe(true);
    const first = old.state.members.find((m) => m.captive === undefined)!;
    expect(new Set(sheep.map((a) => a.group))).toEqual(new Set([first.group]));
    expect(old.state.animalHomes?.knezice?.cell).toEqual(CELL);
    expect(old.state.herd).toBeUndefined();
    expect(old.state.lootFood?.grainKg).toBeCloseTo(r.loot.grainKg, 6);
  });

  it('raid-day napadené vsi v den nájezdu', () => {
    const days = won.events.filter((e) => e.villageId === 'knezice' && e.body.kind === 'raid-day');
    expect(days.length).toBeGreaterThan(0);
    expect(days[0]!.body).toEqual({ kind: 'raid-day', campaignId: 'j1' });
  });

  it('starší nájezd: vůz přidá nosnost (CARTS.loadKg − jídlo na voze)', () => {
    const start = journey();
    start.carts = [{ cartId: 9, kind: 'two-wheel', group: start.groups[0]!.id, foodKg: 100 }];
    const run = legacyRaid(start);
    const r = resultOf(run);
    const food = r.loot.grainKg + r.loot.legumesKg + r.loot.meatKg + r.loot.cheeseKg;
    const carried = run.state.members.reduce((sum, m) => sum + (m.foodKg ?? 0), 0);
    const room = 3 * WAR.carryKg.man - carried + CARTS.loadKg['two-wheel'] - 100;
    expect(food).toBeLessThanOrEqual(room + 1e-6);
    expect(food).toBeGreaterThan(3 * (WAR.carryKg.man - FOOD));
    expect(run.state.carts?.[0]?.lootKg ?? 0).toBeGreaterThan(0);
  });

  it('příkaz Pobít / Odvést / Nechat se zahodí – vzdaní jsou zajatci (groups.md, řádek 40)', () => {
    const kill = command(LAUNCH + 1, 0, { kind: 'surrender', order: 'kill' });
    const run = raid([kill, ATTACK]);
    expect(run.state.parties[0]!.surrendered).toBeUndefined();
    const r = resultOf(run);
    expect(r.fallen).toEqual([]);
    expect(r.captured).toEqual([1, 2, 3]);
  });

  it('uloupené jídlo se jí: napřed vlastní, pak kořist', () => {
    const start = structuredClone(old.state);
    for (const m of start.members) m.foodKg = 0;
    const before = lootKg(start);
    const day = start.day;
    const next = stepWhile(start, [], (s) => s.day < day + 2);
    expect(lootKg(next.state)).toBeLessThan(before);
    expect(next.state.members.every((m) => m.status === 'active')).toBe(true);
    const mix = next.state.lootFood!;
    const sum = mix.grainKg + mix.legumesKg + mix.meatKg + mix.cheeseKg;
    expect(sum).toBeCloseTo(lootKg(next.state), 6);
  });

  it('domů: kořist a dobytek do domovské vsi (campaign-return), zajatci stojí ve vsi věznitele', () => {
    const home = command(old.state.tick + 1, 1, { kind: 'order', order: { kind: 'home' } });
    const returned = (s: JourneyState): boolean => !s.members.some((m) => m.captive === undefined);
    const back = stepWhile(old.state, [home], (s) => !returned(s), 20000);
    const [body] = bodies(back, 'lhota', 'campaign-return');
    if (body?.kind !== 'campaign-return') throw new Error('chybí návrat kořisti');
    expect(body.result.back).toEqual([]);
    expect(body.result.people).toBeUndefined();
    expect(body.result.prisoners).toBeUndefined();
    const captives = back.state.members.filter((m) => m.captive !== undefined);
    expect(captives.map((m) => m.ref.personId)).toEqual([1, 2, 3]);
    for (const m of captives) {
      expect(back.state.groups.find((g) => g.id === m.group)!.cell).toEqual(HOME.cell);
    }
    // kusy se sečtou do stád vsi, kam došly (groups.md, řádek 47 – herd-in)
    expect(body.result.loot?.livestock.sheep).toBe(0);
    expect(bodies(back, 'lhota', 'herd-in')).toEqual([
      { kind: 'herd-in', refId: 'j1', livestock: { sheep: 6, goat: 0, pig: 0, cow: 0 } },
    ]);
    expect(back.state.animals).toBeUndefined();
    const food = body.result.loot!;
    expect(food.grainKg + food.legumesKg + food.meatKg + food.cheeseKg).toBeGreaterThan(0);
  });

  it('vcelku = po kouscích', () => {
    const end = won.state.tick;
    const whole = stepJourney(journey(), end, [ATTACK], raidWorld);
    expect(whole.waiting).toBeNull();
    expect(whole.state).toEqual(won.state);
    expect(whole.villageEvents).toEqual(won.events);
  });
});

describe('Útok na dům je nájezd (groups.md – řádek 58; plán 2026-12-09-house-plunder – Úloha 4)', () => {
  const HOUSE: BuildingTarget = {
    kind: 'building',
    villageId: 'knezice',
    dwellingId: 1,
    houseId: 'h2',
    cell: CELL,
    pos: { x: -860, z: 30 },
  };
  const BURN = command(LAUNCH + 1, 1, { kind: 'attack', target: HOUSE });
  const won = raid([BURN]);

  it('skupina dojde k domu a otevře nájezd na jeho ves – nic nezapaluje, válka jednou', () => {
    // jeden muž proti vsi – ves se nevzdá hned, nájezd běží
    const alone = command(LAUNCH + 1, 1, { kind: 'attack', people: [3], target: HOUSE });
    const open = stepWhile(journey(), [alone], (s) => s.raids === undefined);
    const [r] = open.state.raids!;
    expect(r).toMatchObject({ plunder: true, target: { villageId: 'knezice', pos: HOUSE.pos } });
    expect(open.state.parties.find((p) => p.attack)!.attack).toEqual(HOUSE);
    expect(open.state.burns).toBeUndefined();
    expect(won.attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: expect.any(Number) },
    ]);
    expect(bodies(won, 'knezice', 'building-fire')).toEqual([]);
  });

  it('po vyhraném boji zůstane cíl dům, kořist bez jídla, odnesené zrno zapsané', () => {
    expect(won.state.raids).toBeUndefined();
    expect(won.state.parties[0]!.attack).toEqual({ ...HOUSE, raided: true });
    const r = resultOf(won);
    expect(r.loot.grainKg + r.loot.legumesKg + r.loot.meatKg + r.loot.cheeseKg).toBe(0);
    expect(r.loot.livestock.sheep).toBe(6);
    expect(won.state.keptGrain).toEqual({ knezice: 0 });
  });

  it('pak dům vyplení a zapálí – útok skončí, válka se nepočítá znovu', () => {
    const lit = stepWhile(won.state, [BURN], (s) => s.burns === undefined, 400);
    // co muži unesli ze zásob domu (Úloha 5), ves ztratí
    expect(bodies(lit, 'knezice', 'house-plunder')).toEqual([
      expect.objectContaining({ kind: 'house-plunder', journeyId: 'j1', dwellingId: 1 }),
    ]);
    // co nepobrali, zůstalo v domě a shoří s ním
    const [fire] = bodies(lit, 'knezice', 'building-fire');
    expect(fire).toEqual({
      kind: 'building-fire',
      journeyId: 'j1',
      dwellingId: 1,
      left: expect.objectContaining({ grainKg: expect.any(Number) }),
    });
    expect(fire!.kind === 'building-fire' && fire!.left!.grainKg).toBeGreaterThan(0);
    expect(lit.attacks).toEqual([]);
    expect(lit.state.parties[0]!.attack).toBeUndefined();
  });

  it('druhý Útok na dům téže vsi se přidá k nájezdu – jeden nájezd, obě skupiny pak u domu', () => {
    const both = [
      command(LAUNCH + 1, 1, { kind: 'attack', people: [1, 2], target: HOUSE }),
      command(LAUNCH + 1, 2, { kind: 'attack', people: [3], target: HOUSE }),
    ];
    const run = raid(both);
    expect(bodies(run, 'knezice', 'raid-result')).toHaveLength(1);
    expect(run.attacks).toHaveLength(1);
    const own = run.state.parties.filter((p) => p.attack !== undefined);
    expect(own).toHaveLength(2);
    expect(own.every((p) => p.attack?.kind === 'building' && p.attack.raided === true)).toBe(true);
  });
});

describe('Starší bod s volbou Pobít / Odvést / Nechat (Review Focus 5 plánu zajetí)', () => {
  /** Bod před Úlohou 5: skupina už má volbu ke vzdaným. */
  function chose(order: 'kill' | 'lead' | 'leave'): JourneyState {
    const s = journey();
    s.parties[0]!.surrendered = order;
    return s;
  }

  it('Pobít – vzdaní padnou, nikdo zajat ani odveden', () => {
    const run = raid([ATTACK], chose('kill'));
    const r = resultOf(run);
    expect(r.fallen).toEqual([1, 2, 3]);
    expect(r.led).toEqual([]);
    expect(r.captured).toBeUndefined();
    expect(run.state.members.some((m) => m.captive !== undefined)).toBe(false);
  });

  it('Nechat – vzdaní zůstanou ve vsi', () => {
    const r = resultOf(raid([ATTACK], chose('leave')));
    expect(r.led).toEqual([]);
    expect(r.fallen).toEqual([]);
    expect(r.captured).toBeUndefined();
  });

  it('Odvést – odvedení jdou se stádem a domů v campaign-return jako dřív', () => {
    const led = raid([ATTACK], chose('lead'));
    expect(resultOf(led).led).toEqual([1, 2, 3]);
    expect(led.state.herd?.people?.map((p) => p.id)).toEqual([1, 2, 3]);
    const home = command(led.state.tick + 1, 1, { kind: 'order', order: { kind: 'home' } });
    const back = stepWhile(led.state, [home], () => true, 20000);
    expect(journeyFinished(back.state)).toBe(true);
    const [body] = bodies(back, 'lhota', 'campaign-return');
    if (body?.kind !== 'campaign-return') throw new Error('chybí návrat kořisti');
    expect(body.result.people?.map((p) => p.id)).toEqual([1, 2, 3]);
    expect(bodies(back, 'lhota', 'herd-in')).toEqual([
      { kind: 'herd-in', refId: 'j1', livestock: { sheep: 6, goat: 0, pig: 0, cow: 0 } },
    ]);
  });
});

describe('Útočník, který se v nájezdu vzdal (groups.md, řádky 39 a 43; Úloha 5 plánu zajetí)', () => {
  const owned: CampaignWorld = {
    ...raidWorld,
    alarmOf: (id) =>
      id === 'knezice'
        ? { playerId: 'p2', npc: false, houseId: 'h2' }
        : { playerId: 'p1', npc: false, houseId: 'h1' },
  };

  it('přejde předáním k hráči napadené vsi; u sebe zmizí', () => {
    const alone = command(LAUNCH + 1, 1, { kind: 'attack', people: [3], target: T });
    let state = journey();
    const adoptions: NonNullable<JourneyStep['adoptions']> = [];
    const events: NewVillageEvent[] = [];
    for (let i = 0; i < 6000 && !state.raids?.[0]?.battle; i++) {
      state = stepJourney(state, state.tick + 1, [alone], owned).state;
    }
    const raidId = state.raids![0]!.id;
    const f = state.raids![0]!.battle!.fighters.find((x) => x.side === 'attack')!;
    f.surrendered = true;
    f.yieldedTo = 'defend';
    f.state = 'fled';
    for (let i = 0; i < 6000 && state.raids?.length; i++) {
      const step = stepJourney(state, state.tick + 1, [alone], owned);
      expect(step.waiting).toBeNull();
      adoptions.push(...(step.adoptions ?? []));
      events.push(...step.villageEvents);
      state = step.state;
    }
    expect(state.members.some((m) => m.ref.personId === 3)).toBe(false);
    expect(adoptions).toHaveLength(1);
    const a = adoptions[0]!;
    expect(a).toMatchObject({
      playerId: 'p2',
      villageId: 'knezice',
      body: {
        kind: 'adopt',
        adoptId: expect.stringMatching(`^yield:j1:raid:${raidId}:`),
        cell: CELL,
      },
    });
    expect(a.body.people).toHaveLength(1);
    expect(a.body.people[0]).toMatchObject({
      recruit: { ref: { villageId: 'lhota', personId: 3 }, strength: 0 },
      captive: {
        prisonerId: 'journey:j1:lhota:3',
        captorVillageId: 'knezice',
        home: { villageId: 'lhota', playerId: 'p1', houseId: 'h1' },
      },
    });
    const taken = events.filter((e) => e.villageId === 'lhota' && e.body.kind === 'captives-taken');
    expect(taken.map((e) => e.body)).toEqual([
      {
        kind: 'captives-taken',
        captorVillageId: 'knezice',
        taken: [{ prisonerId: 'journey:j1:lhota:3', personId: 3 }],
      },
    ]);
  });

  it('přejde hned ve chvíli vzdání – nájezd běží dál a hráč ho už nemůže odvést', () => {
    // jeden muž proti vsi (ves se nevzdá hned), pak přijdou další dva – boj trvá
    const alone = command(LAUNCH + 1, 1, { kind: 'attack', people: [3], target: T });
    let state = journey();
    for (let i = 0; i < 6000 && !state.raids?.[0]?.battle; i++) {
      state = stepJourney(state, state.tick + 1, [alone], owned).state;
    }
    for (const x of state.raids![0]!.battle!.fighters) x.health = 1000;
    const two = command(state.tick + 1, 2, { kind: 'attack', people: [1, 2], target: T });
    const fighting = (s: JourneyState): number =>
      (s.raids?.[0]?.battle?.fighters ?? []).filter((x) => x.side === 'attack').length;
    for (let i = 0; i < 6000 && fighting(state) < 3; i++) {
      state = stepJourney(state, state.tick + 1, [two], owned).state;
    }
    const raid = state.raids![0]!;
    const at = raid.people.indexOf(3);
    const f = raid.battle!.fighters.find((x) => x.side === 'attack' && x.ref === at)!;
    f.surrendered = true;
    f.yieldedTo = 'defend';
    f.state = 'fled';
    const step = stepJourney(state, state.tick + 1, [two], owned);
    expect(step.waiting).toBeNull();
    expect(step.state.raids?.[0]?.battle?.outcome).toBe('ongoing');
    expect(step.state.members.some((m) => m.ref.personId === 3)).toBe(false);
    const given = (step.adoptions ?? []).map((a) => ({
      adoptId: a.body.adoptId,
      people: a.body.people.map((p) => p.recruit.ref.personId),
    }));
    expect(given).toEqual([{ adoptId: `yield:j1:raid:${raid.id}:${state.tick + 1}`, people: [3] }]);
    // do konce nájezdu už podruhé ne
    const later: number[] = [];
    state = step.state;
    for (let i = 0; i < 6000 && state.raids?.length; i++) {
      const next = stepJourney(state, state.tick + 1, [two], owned);
      for (const a of next.adoptions ?? []) {
        later.push(...a.body.people.map((p) => p.recruit.ref.personId));
      }
      state = next.state;
    }
    expect(later).not.toContain(3);
  });
});

describe('raidHostOf', () => {
  it('útočníci v pořadí nájezdu, bez mrazu a nucení; hlouček skupiny je hlouček nájezdu', () => {
    const s = journey();
    const raid = {
      id: 5,
      target: { villageId: 'knezice', cell: CELL, pos: T.pos },
      houseId: 'h2',
      parties: [0],
      people: [3, 1, 2],
      openedTick: LAUNCH,
      loot: { foodKg: 0, herd: 0 },
      captives: [],
      discovered: [],
    };
    const host = raidHostOf(s, raid, VILLAGES.lhota!);
    expect(host.members.map((m) => m.ref.personId)).toEqual([3, 1, 2]);
    expect(host.members.every((m) => m.vigor === 1 && !m.forced && m.status === 'active')).toBe(
      true,
    );
    expect(host.groups).toEqual(s.groups);
    expect(host.assembly).toEqual(HOME);
    expect(host.target.villageId).toBe('knezice');
  });
});

describe('Druhá skupina téže výpravy se přidá k běžícímu nájezdu (groups.md, bod 30)', () => {
  const ATTACK_A = command(LAUNCH + 1, 1, { kind: 'attack', people: [1, 2], target: T });
  const opened = (s: JourneyState): boolean => s.raids?.[0]?.battle !== undefined;
  const attackers = (s: JourneyState): number[] =>
    (s.raids?.[0]?.battle?.fighters ?? []).filter((f) => f.side === 'attack').map((f) => f.ref);

  it('obě skupiny dojdou naráz – jeden nájezd, útočníci obou skupin na jedné straně', () => {
    const both = [ATTACK_A, command(LAUNCH + 1, 2, { kind: 'attack', people: [3], target: T })];
    const run = raid(both);
    // ves se přesile vzdá hned v prvním taktu – jeden nájezd; jídlo je v domech (Úloha 4 plánu
    // 2026-12-09-house-plunder), dobytek jde za hloučkem prvního nosiče
    expect(bodies(run, 'knezice', 'raid-result')).toHaveLength(1);
    expect(run.attacks).toHaveLength(1);
    expect(resultOf(run).loot.livestock.sheep).toBe(6);
    expect(run.state.animals).toHaveLength(6);
    expect(run.state.parties.every((p) => p.attack === undefined)).toBe(true);
  });

  it('přijde-li za boje, vstoupí do něj u svého hloučku; konec nájezdu pro obě skupiny', () => {
    // jeden muž proti vsi – ves se nevzdá hned, boj běží, než dojdou ostatní
    const alone = command(LAUNCH + 1, 1, { kind: 'attack', people: [3], target: T });
    const start = stepWhile(journey(), [alone], (s) => !opened(s));
    expect(attackers(start.state)).toHaveLength(1);
    // ať boj trvá, než ostatní dojdou – ozbrojení muži se vzdají pod 50 zdraví (groups.md, řádek 43)
    for (const f of start.state.raids![0]!.battle!.fighters) f.health = 1000;
    const late = command(start.state.tick + 1, 2, { kind: 'attack', people: [1, 2], target: T });
    const joined = stepWhile(start.state, [late], (s) => attackers(s).length < 3);
    const r = joined.state.raids![0]!;
    expect(r.parties).toHaveLength(2);
    const one = r.people.indexOf(1);
    const fighter = r.battle!.fighters.find((f) => f.side === 'attack' && f.ref === one)!;
    const group = joined.state.groups.find((g) =>
      joined.state.members.some((m) => m.ref.personId === 1 && m.group === g.id),
    )!;
    expect(Math.hypot(fighter.pos.x - group.pos.x, fighter.pos.z - group.pos.z)).toBeLessThan(15);
    const end = raid([], joined.state);
    expect(end.state.raids).toBeUndefined();
    expect(end.state.parties.every((p) => p.attack === undefined)).toBe(true);
  });
});

describe('Ves se vzdala – Začít znovu obránce (war.md – Začít znovu během nájezdu)', () => {
  const opened = (s: JourneyState): boolean => s.raids?.[0]?.battle !== undefined;
  /** Jeden muž proti vsi, boj trvá (zdraví) a muž 1 nese 7 kg kořisti z dřívějška. */
  function fighting(): JourneyState {
    const alone = command(LAUNCH + 1, 1, { kind: 'attack', people: [3], target: T });
    const start = stepWhile(journey(), [alone], (s) => !opened(s)).state;
    for (const f of start.raids![0]!.battle!.fighters) f.health = 1000;
    start.members.find((m) => m.ref.personId === 3)!.lootKg = 7;
    return start;
  }
  const yielded = (s: JourneyState, byPlayer = 'p1'): JourneyIntent => ({
    tick: s.tick + 1,
    seq: 9,
    byPlayer,
    body: { kind: 'raid-yielded', villageId: 'knezice' },
  });

  it('isRaidRunning: vede ho skupina a boj není rozhodnutý', () => {
    const r = fighting().raids![0]!;
    expect(isRaidRunning(r)).toBe(true);
    expect(isRaidRunning({ ...r, parties: [] })).toBe(false);
    expect(isRaidRunning({ ...r, raidDay: SUMMER })).toBe(false);
    expect(isRaidRunning({ ...r, battle: { ...r.battle!, outcome: 'attackers' } })).toBe(false);
    expect(isRaidRunning({ ...r, battle: undefined })).toBe(true);
  });

  it('raidYielded: skupiny nájezdu na tu ves jdou domů, nájezd na jinou ves ne', () => {
    const s = fighting();
    const other = { ...structuredClone(s.raids![0]!), id: 99, parties: [77] };
    other.target = { ...other.target, villageId: 'jina' };
    s.raids!.push(other);
    raidYielded(s, 'knezice');
    const raider = s.parties.find((p) => p.id !== 77 && p.phase === 'returning');
    expect(raider).toBeDefined();
    expect(raider!.attack).toBeUndefined();
    expect(s.raids![0]!.parties).toEqual([]);
    expect(isRaidRunning(s.raids![0]!)).toBe(false);
    expect(s.raids![1]!.parties).toEqual([77]);
  });

  it('záměr raid-yielded: nájezd skončí ústupem, skupina jde domů a kořist nese dál', () => {
    const s = fighting();
    const [led] = s.raids![0]!.parties;
    const run = stepWhile(s, [yielded(s)], (x) => (x.raids?.length ?? 0) > 0, 20);
    expect(run.state.raids).toBeUndefined();
    expect(run.state.parties.find((p) => p.id === led)?.phase).toBe('returning');
    expect(run.state.members.find((m) => m.ref.personId === 3)!.lootKg).toBe(7);
    // výsledek do vsi jednou – boj skončil ústupem útočníků
    const result = bodies(run, 'knezice', 'raid-result');
    expect(result).toHaveLength(1);
  });

  it('záměr raid-yielded od cizího hráče se zahodí – nájezd běží dál', () => {
    const s = fighting();
    const run = stepWhile(s, [yielded(s, 'p2')], () => true, 3);
    expect(run.state.raids).toHaveLength(1);
    expect(isRaidRunning(run.state.raids![0]!)).toBe(true);
  });
});

describe('Výprava rodu, který převzalo NPC – záměr all-home (population.md – Rod převezme NPC)', () => {
  const opened = (s: JourneyState): boolean => s.raids?.[0]?.battle !== undefined;
  /**
   * Dvě skupiny: muž 3 vede nájezd na Kněžice (boj trvá – zdraví) a nese 7 kg kořisti z dřívějška,
   * muži 1 a 2 stojí na mapě Kněžic a vede je NPC velitel.
   */
  function twoParties(): JourneyState {
    const alone = command(LAUNCH + 1, 1, { kind: 'attack', people: [3], target: T });
    const start = stepWhile(journey(), [alone], (s) => !opened(s)).state;
    for (const f of start.raids![0]!.battle!.fighters) f.health = 1000;
    start.members.find((m) => m.ref.personId === 3)!.lootKg = 7;
    const standing = start.parties.find((p) => !start.raids![0]!.parties.includes(p.id))!;
    standing.npcLead = { personId: 1 };
    return start;
  }
  const allHome = (s: JourneyState, byPlayer = 'p1', seq = 9): JourneyIntent => ({
    tick: s.tick + 1,
    seq,
    byPlayer,
    body: { kind: 'all-home', playerId: 'npc-h1' },
  });

  it('allHome: obě skupiny jdou domů (i ta s NPC velitelem), výprava patří NPC účtu', () => {
    const s = twoParties();
    expect(s.parties).toHaveLength(2);
    expect(s.parties.every((p) => p.phase === 'out')).toBe(true);
    allHomeOf(s, 'npc-h1');
    expect(s.playerId).toBe('npc-h1');
    expect(s.parties.every((p) => p.phase === 'returning' && p.attack === undefined)).toBe(true);
    expect(s.raids![0]!.parties).toEqual([]);
    expect(isRaidRunning(s.raids![0]!)).toBe(false);
  });

  it('záměr all-home: nájezd skončí ústupem, kořist jde domů a výprava doma skončí', () => {
    const s = twoParties();
    const intents = [allHome(s)];
    const run = stepWhile(s, intents, (x) => (x.raids?.length ?? 0) > 0, 20);
    expect(run.state.raids).toBeUndefined();
    expect(run.state.playerId).toBe('npc-h1');
    expect(run.state.parties.every((p) => p.phase === 'returning')).toBe(true);
    expect(run.state.members.find((m) => m.ref.personId === 3)!.lootKg).toBe(7);
    // výsledek do vsi jednou – boj skončil ústupem útočníků
    expect(bodies(run, 'knezice', 'raid-result')).toHaveLength(1);
    const home = stepWhile(run.state, intents, () => true);
    expect(home.state.phase).toBe('done');
    expect(journeyFinished(home.state)).toBe(true);
  });

  it('zajatci jdou se skupinou domů', () => {
    const won = raid([ATTACK]).state;
    expect(won.parties.some((p) => p.phase === 'out')).toBe(true);
    const held = won.members.filter((m) => m.captive !== undefined).length;
    expect(held).toBeGreaterThan(0);
    const run = stepWhile(won, [allHome(won)], () => true, 1);
    expect(run.state.parties.every((p) => p.phase === 'returning')).toBe(true);
    expect(run.state.members.filter((m) => m.captive !== undefined)).toHaveLength(held);
  });

  it('záměr all-home od cizího hráče se zahodí – nájezd běží dál, výprava patří hráči', () => {
    const s = twoParties();
    const run = stepWhile(s, [allHome(s, 'p2')], () => true, 3);
    expect(run.state.playerId).toBe('p1');
    expect(run.state.raids).toHaveLength(1);
    expect(isRaidRunning(run.state.raids![0]!)).toBe(true);
    expect(run.state.parties.every((p) => p.phase === 'out')).toBe(true);
  });

  it('dvakrát týž záměr nic nezdvojí – druhý už výprava nepřijme', () => {
    const s = twoParties();
    const once = stepJourney(s, s.tick + 1, [allHome(s)], raidWorld);
    const twice = stepJourney(s, s.tick + 1, [allHome(s), allHome(s, 'p1', 10)], raidWorld);
    expect(twice.state).toEqual(once.state);
    // záměr hráče po předání výpravy už neplatí – rozkazy dává NPC účet
    const later = command(s.tick + 2, 11, { kind: 'attack', target: T });
    const after = stepJourney(s, s.tick + 2, [allHome(s), later], raidWorld);
    expect(after.state.parties.every((p) => p.phase === 'returning')).toBe(true);
  });

  it('skupina už na cestě domů zůstane beze změny', () => {
    const s = twoParties();
    const standing = s.parties.find((p) => p.npcLead !== undefined)!;
    turnHome(s, standing);
    const before = structuredClone(standing);
    const groups = structuredClone(s.groups.filter((g) => g.party === standing.id));
    allHomeOf(s, 'npc-h1');
    expect(s.parties.find((p) => p.id === standing.id)).toEqual(before);
    expect(s.groups.filter((g) => g.party === standing.id)).toEqual(groups);
  });
});
