import { describe, expect, it } from 'vitest';
import { churchStock } from '../../village/core/church-stores';
import { kin } from '../../village/__tests__/kin-fixtures';
import type { VillageState } from '../../village/types';
import { sameCell } from '../../village/people/world-grid';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import type {
  JourneyCommand,
  JourneyIntent,
  JourneyState,
  PartyPresence,
  PartyTarget,
} from '../journey-types';
import { msOfTick } from '../ticks';
import { LAUNCH, SUMMER, world as clock } from './campaign-fixtures';
import {
  CELL,
  DOOR,
  FAR,
  FOREST_MAP,
  held,
  knezice,
  lootOf,
  ofKind,
  RAIDED,
  run,
  worldOf,
  type Run,
} from './church-fixtures';

// Hořící střecha vyžene lidi ven (groups.md – řádky 35 a 56; plán 2026-12-10-church-attack –
// Rozhodnutí plánu 8, Úloha 7): jsou-li v kostele lidé (fakta `church`), útočníci kostel nevyplení
// (dveře jsou zavřené) a rovnou zapálí střechu – svíčky a víno shoří celé. V taktu zapálení si výprava
// zapíše skupiny v kostele (`JourneyChurch.defenders`) a jejich výpravám pošle `smoke-out`; v taktu
// doručení všichni vyjdou dveřmi – nikdo neuhoří. Útok pak přejde na první z nich, která stojí venku:
// ozbrojení se brání, neozbrojení se po dostižení vzdají (řádek 43).

const KNEZICE = { villageId: 'knezice', name: 'Kněžice', cell: CELL, pos: { ...FAR } };
const IN_CHURCH = { villageId: 'knezice', churchId: 50 };
const SMOKE: JourneyCommand = { kind: 'smoke-out', villageId: 'knezice', churchId: 50 };

/** Cíl Útoku na skupinu `partyId` výpravy `journeyId` hráče Kněžic. */
const party = (journeyId: string, partyId = 0): PartyTarget => ({
  kind: 'party',
  journeyId,
  partyId,
  playerId: 'p2',
  houseId: 'h2',
  villageId: 'knezice',
});

/** Fakta skupiny `partyId` výpravy `journeyId` – lidé Kněžic `members` u dveří (v kostele, nebo venku). */
function presence(journeyId: string, members: number[], inside = true, partyId = 0): PartyPresence {
  return {
    ...party(journeyId, partyId),
    fight: null,
    groups: [{ cell: { ...CELL }, pos: { ...DOOR }, members }],
    home: KNEZICE,
    ...(inside ? { church: { ...IN_CHURCH } } : {}),
  };
}

/** Svět Kněžic s fakty skupin `facts` na mapě kostela. */
function withFacts(v: VillageState, facts: PartyPresence[], map?: CampaignMap): CampaignWorld {
  return { ...worldOf(v, map), partiesOn: (cell) => (sameCell(cell, CELL) ? facts : []) };
}

/** Kněžice s dalšími lidmi 3 (muž) a 4 (žena). */
function bigger(): VillageState {
  const v = knezice();
  v.people.push(
    kin({ id: 3, age: 35, sex: 'male', home: 7 }, SUMMER),
    kin({ id: 4, age: 25, sex: 'female', home: 7 }, SUMMER),
  );
  return v;
}

/**
 * Výprava `j2` hráče Kněžic s lidmi `ids`, každý ve vlastním hloučku a skupině; hloučky `inside`
 * jsou v kostele 50 (na dveřích), ostatní stojí na `FAR`.
 */
function defender(ids: number[], inside: number[]): JourneyState {
  const s = newJourney(
    {
      id: 'j2',
      seed: 7,
      playerId: 'p2',
      houseId: 'h2',
      home: KNEZICE,
      recruits: ids.map((id) => ({
        ref: { villageId: 'knezice', personId: id },
        lord: false,
        strength: 1,
        fight: 50,
        foodKg: 5,
        bornDay: SUMMER - 30 * 365,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  const first = s.groups[0]!;
  s.groups = [];
  s.parties = [];
  for (const m of s.members) {
    const id = s.nextId++;
    const g = { ...structuredClone(first), id, party: id, cell: { ...CELL }, pos: { ...FAR } };
    if (inside.includes(m.ref.personId)) {
      g.pos = { ...DOOR };
      g.inside = { kind: 'church', ...IN_CHURCH, door: { ...DOOR }, enteredTick: LAUNCH };
    }
    s.groups.push(g);
    s.parties.push({ id, phase: 'out', arrivedTick: LAUNCH });
    m.group = id;
  }
  return s;
}

const smokeAt = (tick: number, byPlayer = 'p2'): JourneyIntent => ({
  tick,
  seq: 1,
  byPlayer,
  body: SMOKE,
});

describe('lidé v kostele – rovnou zapálit, svíčky a víno shoří (Rozhodnutí plánu 8)', () => {
  it('šípy: nevyplení, zapíše skupiny v kostele a jejich výpravám pošle smoke-out', () => {
    const v = knezice();
    const stock = churchStock(v, SUMMER, 50);
    const facts = [presence('j2', [1]), presence('j3', [2], true, 4)];
    const r = run(withFacts(v, facts), held({ line: [1] }), 400);
    expect(ofKind(r, 'church-plunder')).toEqual([]);
    expect(lootOf(r.state)).toBe(0);
    const [fire] = ofKind(r, 'church-fire');
    expect(fire!.body).toEqual({
      kind: 'church-fire',
      journeyId: 'j1',
      churchId: 50,
      left: { waxKg: expect.closeTo(stock.waxKg, 9), wineL: expect.closeTo(stock.wineL, 9) },
    });
    expect(r.state.churches).toEqual([
      {
        villageId: 'knezice',
        churchId: 50,
        litDay: fire!.day - 1,
        arrows: true,
        defenders: [party('j2'), party('j3', 4)],
      },
    ]);
    expect(r.commands).toEqual([
      { journeyId: 'j2', tick: r.firedTick, body: SMOKE },
      { journeyId: 'j3', tick: r.firedTick, body: SMOKE },
    ]);
    // lidé jsou pořád uvnitř – útok čeká, až vyjdou
    expect(r.state.parties[0]!.attack).toEqual(RAIDED);
  });

  it('žebřík z lesa: totéž vykouření', () => {
    const v = knezice();
    const facts = [presence('j2', [1, 2])];
    const r = run(withFacts(v, facts, FOREST_MAP), held(), 600);
    expect(ofKind(r, 'church-plunder')).toEqual([]);
    expect(ofKind(r, 'church-fire')).toHaveLength(1);
    expect(r.state.churches![0]).toMatchObject({ defenders: [party('j2')] });
    expect(r.state.churches![0]!.ladder).toBeDefined();
    expect(r.commands).toEqual([{ journeyId: 'j2', tick: r.firedTick, body: SMOKE }]);
  });

  it('vlastní výprava v kostele se nevykuřuje; prázdný kostel se plení jako dřív', () => {
    const v = knezice();
    const own = { ...presence('j1', [3]), playerId: 'p1', houseId: 'h1', villageId: 'lhota' };
    const r = run(withFacts(v, [own]), held({ line: [1] }), 400);
    expect(ofKind(r, 'church-plunder')).toHaveLength(1);
    expect(r.commands).toEqual([]);
    expect(r.state.churches![0]!.defenders).toBeUndefined();
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });
});

describe('vykouření – v taktu doručení všichni vyjdou dveřmi (Review Focus 2)', () => {
  it('hloučky v kostele vyjdou na dveře, nikdo nezemře; kdo jde dovnitř, zůstane venku', () => {
    const v = bigger();
    const world = worldOf(v);
    const s = defender([1, 2, 3], [1, 2]);
    // muž 3 jde od FAR ke dveřím a chce vejít; kouř přijde, než dojde
    const enter: JourneyIntent = {
      tick: LAUNCH + 1,
      seq: 1,
      byPlayer: 'p2',
      body: { kind: 'enter', people: [3], target: { kind: 'church', ...IN_CHURCH } },
    };
    const at = LAUNCH + 3;
    const intents = [enter, smokeAt(at)];
    const before = stepJourney(s, at - 1, intents, world);
    expect(before.state.groups.filter((g) => g.inside).map((g) => g.id)).toEqual([1, 2]);
    const step = stepJourney(before.state, at, intents, world);
    expect(step.waiting).toBeNull();
    const out = step.state;
    expect(out.groups.filter((g) => g.inside)).toEqual([]);
    for (const id of [1, 2]) {
      const g = out.groups.find((x) => x.id === id)!;
      expect(g.pos).toEqual(DOOR);
      expect(g.goal).toBeNull();
      expect(out.parties.find((p) => p.id === g.party)!.arrivedTick).toBe(at);
    }
    expect(out.members.every((m) => m.status === 'active')).toBe(true);
    expect(step.villageEvents.filter((e) => e.body.kind === 'journey-casualty')).toEqual([]);
    // muž 3 dojde ke dveřím, ale do hořícího kostela nevejde
    const later = stepJourney(out, at + 200, intents, world).state;
    const walker = later.groups.find((g) => g.id === later.members[2]!.group)!;
    expect(walker.inside).toBeUndefined();
    expect(walker.entering).toBeUndefined();
    expect(later.groups.filter((g) => g.inside)).toEqual([]);
  });

  it('kouř z jiného kostela nebo od cizího hráče nic; starší bod bez záměru – zůstanou uvnitř', () => {
    const world = worldOf(knezice());
    const s = defender([1, 2], [1, 2]);
    const other: JourneyIntent = {
      ...smokeAt(LAUNCH + 2),
      body: { kind: 'smoke-out', villageId: 'knezice', churchId: 51 },
    };
    const foreign = smokeAt(LAUNCH + 2, 'p1');
    const step = stepJourney(s, LAUNCH + 5, [other, foreign], world);
    expect(step.state.groups.filter((g) => g.inside).map((g) => g.id)).toEqual([1, 2]);
    const none = stepJourney(s, LAUNCH + 5, [], world);
    expect(none.state).toEqual(step.state);
  });

  it('vcelku = po kouscích (1 / 7 / 40 přes JSON)', () => {
    const world = worldOf(bigger());
    const s = defender([1, 2, 3], [1, 2]);
    const intents = [smokeAt(LAUNCH + 17)];
    const whole = stepJourney(structuredClone(s), LAUNCH + 120, intents, world);
    for (const chunk of [1, 7, 40]) {
      let state: JourneyState = structuredClone(s);
      while (state.tick < LAUNCH + 120) {
        const step = stepJourney(state, Math.min(LAUNCH + 120, state.tick + chunk), intents, world);
        state = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(state).toEqual(JSON.parse(JSON.stringify(whole.state)));
    }
  });
});

describe('útok přejde na ty, kdo vyšli (Rozhodnutí plánu 8; groups.md – řádek 43)', () => {
  /** Útočník po zapálení: kostel 50 hoří, v kostele byla skupina 0 výpravy j2. */
  const lit = (): JourneyState => {
    const s = held({ line: [1] });
    s.churches = [
      { ...IN_CHURCH, litDay: s.day, arrows: true, defenders: [party('j3'), party('j2')] },
    ];
    return s;
  };

  it('jsou pořád uvnitř – útok čeká; nikdo uvnitř ani venku – útok skončí bez události', () => {
    const v = knezice();
    const waiting = run(withFacts(v, [presence('j2', [1, 2])]), lit(), 20);
    expect(waiting.state.parties[0]!.attack).toEqual(RAIDED);
    expect(waiting.events.filter((e) => e.body.kind.startsWith('church-'))).toEqual([]);
    expect(waiting.commands).toEqual([]);
    const gone = run(withFacts(v, []), lit(), 1);
    expect(gone.state.parties[0]!.attack).toBeUndefined();
    expect(gone.events).toEqual([]);
    expect(gone.commands).toEqual([]);
  });

  /** Útočník po zapálení s fakty lidí Kněžic `members` venku u dveří: takt po taktu do konce boje. */
  const fightOut = (members: number[]): { first: Run; ticks: number; losses: unknown } => {
    const world = withFacts(knezice(), [presence('j2', members, false)]);
    const first = run(world, lit(), 1);
    let r = first;
    let ticks = 1;
    while (r.state.fights !== undefined && ticks < 400) {
      r = run(world, r.state, 1);
      ticks++;
      first.commands.push(...r.commands);
    }
    expect(r.state.fights).toBeUndefined();
    return {
      first,
      ticks,
      losses: first.commands.find((c) => c.body.kind === 'army-losses')!.body,
    };
  };

  it('vyšli: Útok na první skupinu venku – boj hned v dohledu, napadená dostane engaged', () => {
    const { first } = fightOut([1, 2]);
    expect(first.state.parties[0]!.attack).toEqual(party('j2'));
    expect(first.state.fights).toHaveLength(1);
    expect(first.commands[0]).toEqual({
      journeyId: 'j2',
      tick: first.state.tick,
      body: { kind: 'engaged', party: 0, by: { journeyId: 'j1', fightId: expect.any(Number) } },
    });
  });

  it('neozbrojená žena se po dostižení hned vzdá, ozbrojený muž bojuje, dokud ho nezraní', () => {
    const woman = fightOut([2]);
    expect(woman.losses).toMatchObject({ party: 0, fallen: [], wounded: [], captured: [2] });
    expect(woman.ticks).toBeLessThanOrEqual(2);
    const man = fightOut([1]);
    expect(man.ticks).toBeGreaterThan(10);
    const l = man.losses as { fallen: number[]; wounded: number[]; captured?: number[] };
    expect([...l.fallen, ...l.wounded, ...(l.captured ?? [])]).toEqual([1]);
  });
});

describe('vcelku = po kouscích – útočník (Review Focus 3)', () => {
  it('cesta, šípy a vykouření: tytéž události, záměry a týž takt zapálení (1 / 7 / 40)', () => {
    const world = withFacts(knezice(), [presence('j2', [1, 2])]);
    const from = held({ at: FAR, line: [1] });
    const whole = run(world, structuredClone(from), 600, 600);
    expect(whole.commands).toHaveLength(1);
    const one = run(world, structuredClone(from), 600, 1);
    expect(one.firedTick).toBeGreaterThan(LAUNCH + 1);
    for (const chunk of [1, 7, 40]) {
      const r = run(world, structuredClone(from), 600, chunk);
      expect(r.state).toEqual(whole.state);
      expect(r.events).toEqual(whole.events);
      expect(r.commands).toEqual(whole.commands);
    }
    expect(whole.commands[0]!.tick).toBe(one.firedTick);
  });
});
