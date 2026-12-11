import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import { sameCell, type GridCell } from '../../domain/village/people/world-grid';
import type { VillageState } from '../../domain/village/types';
import {
  addHunters,
  msOfTick,
  newJourney,
  releaseQuarry,
  stepJourney,
  type CampaignWorld,
  type HuntStart,
  type JourneyCommand,
  type JourneyRecruit,
  type JourneyState,
  type NewHunter,
  type NewJourney,
} from '../../domain/war';
import { LAUNCH, MEADOW, SUMMER, world } from '../../domain/war/__tests__/war-fixtures';
import type { JourneyCells } from '../campaigns';
import { newCampaignMemory } from '../step-shared';
import { playerSeesChange, stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaign-lock';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryWorldReports } from './in-memory-world-reports';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPassages } from './in-memory-passages';
import { InMemoryPatrols } from './in-memory-patrols';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryWars } from './in-memory-wars';

// Smyčka výjezdů nad porty v paměti (plán 2026-11-13 – Úloha 4): výjezd dojede a vrátí se přes
// kola workeru (s restartem i s pamětí = vcelku), pád mezi uložením bodu a doručením doručí návrat
// i upozornění právě jednou (Review Focus 4), vjezd na mapu rodu ve válce skupinu domů nepošle
// (groups.md, bod 8), chyba jednoho výjezdu nezastaví ostatní a zaniklá domovská ves výjezd ukončí.

const NOW = new Date(world.startMs + 400 * 86_400_000);
/** Domov – Lhota na políčku (0, 0), kde stojí i sídlo hráče `pa`. */
const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
/** Mapa rodu hráče `pb` na východ od domova. */
const EAST = { x: 1, y: 0 };
/** Konec běhů – výjezd s 3 dny čekání je dávno doma. */
const END = LAUNCH + 3000;
/** Rozkaz „Domů“ v taktu +300 – výjezd je doma dřív než v taktu +700. */
const HOMEWARD = { tick: LAUNCH + 300, byPlayer: 'pa', body: { kind: 'home' as const } };

/** Rozkaz „Přes okraj“ na nesousední políčko se zahodí – skupina stojí doma. */
const STAND = { kind: 'cross' as const, cell: { x: 5, y: 5 } };

/** Rozkaz „Přes okraj“ na východ jen pro osobu 2 – rozdělí ji od osoby 1 do vlastní skupiny. */
const SECOND_EAST = {
  tick: LAUNCH + 8,
  byPlayer: 'pa',
  body: {
    kind: 'order' as const,
    order: { kind: 'cross' as const, cell: EAST },
    people: [2],
  },
};

/** Lov z Lhoty: dveře lesa 100 m na západ od dvorce, jelen vyběhne 40 m ke dvorci. */
const HUNT_START: HuntStart = {
  quarry: 'stag',
  day: SUMMER,
  door: { x: -95, z: 5 },
  out: { x: -55, z: 5 },
  dogs: 1,
};

/** Útočník souboje u dvorce (osobu doplní test). */
const STRIKER: NewHunter = {
  personId: 0,
  pos: { x: 5, z: 5 },
  mounted: false,
  strength: 2,
  footStrength: 2,
  skills: { bow: 0, combat: 50, riding: 0 },
  lineMan: false,
  health: 100,
};

/** Muž výjezdu – osoba 1 je vojvoda Bořivoj. */
function man(personId: number): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 2,
    fight: 50,
    ...(personId === 1 ? { name: 'Bořivoj' } : {}),
  };
}

/** Lhota s muži výjezdu, dopočtená za konec běhů (bariéra vsí výjezd nezdrží). */
const HOME_STATE: VillageState = village(
  [1, 2].map((id) => kin({ id, age: 30, sex: 'male' })),
  undefined,
  { lastDay: SUMMER + 30 },
);

/** Výjezd hráče `pa` z Lhoty, první rozkaz 300 m na východ (na domovské mapě). */
function journey(overrides: Partial<NewJourney> = {}): JourneyState {
  const state = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'pa',
      houseId: 'h-pa',
      home: HOME,
      recruits: [man(1), man(2)],
      startMs: msOfTick(LAUNCH, world),
      order: { kind: 'go', pos: { x: 305, z: 5 } },
      ...overrides,
    },
    world,
  );
  // oba jedou na koni (výprava osedlá koně až příkazem – tady stav po osedlání)
  for (const m of state.members) Object.assign(m, { mounted: true, horse: 'ridden' as const });
  return state;
}

/** Svět výpočtu vcelku – tytéž mapy a vsi jako porty v paměti. */
const WHOLE: CampaignWorld = {
  clock: world,
  landscapeOf: () => MEADOW,
  villageAt: (villageId) => (villageId === 'lhota' ? HOME_STATE : null),
  villageGone: (villageId) => villageId !== 'lhota',
};

interface Setup {
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
  notices: InMemoryNotices;
  knowledge: InMemoryKnowledge;
  lock: InMemoryCampaignLock;
  houses: InMemoryHouses;
  wars: InMemoryWars;
  settlements: InMemorySettlements;
}

/** Rody `pa` (sídlo na domovském políčku) a `pb` (na východ), Lhota a porty v paměti. */
async function setup(): Promise<Setup> {
  const journeys = new InMemoryJourneys();
  const villages = new InMemoryVillages();
  villages.records.set('lhota', {
    id: 'lhota',
    settlementId: 's-lhota',
    name: 'Lhota',
    state: HOME_STATE,
    version: 1,
  });
  const notices = new InMemoryNotices();
  const knowledge = new InMemoryKnowledge();
  const lock = new InMemoryCampaignLock();
  const houses = new InMemoryHouses();
  const wars = new InMemoryWars();
  const settlements = new InMemorySettlements();
  await houses.create({ playerId: 'pa', kind: 'player', createdAt: NOW });
  await houses.create({ playerId: 'pb', kind: 'player', createdAt: NOW });
  await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  await settlements.create({
    ownerId: 'pb',
    landscapeSeed: 2,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: EAST,
  });
  const cells: JourneyCells = {
    mapOf: () => Promise.resolve(MEADOW),
    villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
  };
  const deps: StepJourneysDeps = {
    journeys,
    campaignLock: lock,
    cells,
    villages,
    notices,
    knowledge,
    patrols: new InMemoryPatrols(),
    world,
    wars,
  };
  return { deps, journeys, villages, notices, knowledge, lock, houses, wars, settlements };
}

/** Id rodů hráčů `pa` a `pb`. */
async function warHouses(s: Setup): Promise<[string, string]> {
  const [a, b] = [await s.houses.activeOf('pa'), await s.houses.activeOf('pb')];
  return [a!.id, b!.id];
}

/** Válka rodů hráčů `pa` a `pb`. */
async function startWar(s: Setup): Promise<void> {
  await s.wars.start({
    houses: await warHouses(s),
    startedAt: NOW,
    startedDay: SUMMER,
    how: 'declared',
  });
}

/** Záměry výjezdů bez `seq` (takt, hráč, rozkaz). */
function queued(journeys: InMemoryJourneys): unknown[] {
  return journeys.intents.map(({ journeyId, tick, byPlayer, body }) => ({
    journeyId,
    tick,
    byPlayer,
    body,
  }));
}

/** První takt, kdy skupina výjezdu `start` (bez rozkazů, vcelku) stojí na políčku `cell`. */
function firstTickOn(start: JourneyState, cell: GridCell, limit: number): number {
  let [lo, hi] = [start.tick, limit];
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (sameCell(stepJourney(start, mid, [], WHOLE).state.groups[0]!.cell, cell)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Kola smyčky po 1 s (4 takty, nebo `every`) od taktu `from` do `to`; výsledky kol. */
async function rounds(
  deps: StepJourneysDeps,
  from: number,
  to: number,
  every = 4,
): Promise<string[]> {
  const outcomes: string[] = [];
  for (let tick = from; tick <= to; tick += every) {
    for (const r of await stepJourneys(deps, { nowMs: msOfTick(tick, world) })) {
      outcomes.push(r.outcome);
    }
  }
  return outcomes;
}

async function stored(journeys: InMemoryJourneys, id = 'j1'): Promise<JourneyState> {
  return (await journeys.checkpoint(id))!.state;
}

/** Uložené kontrolní body (JSON) v pořadí uložení. */
function recordSaves(journeys: InMemoryJourneys): string[] {
  const saved: string[] = [];
  const realSave = journeys.saveCheckpoint.bind(journeys);
  journeys.saveCheckpoint = async (id, input): ReturnType<typeof realSave> => {
    const result = await realSave(id, input);
    if (result === 'saved') saved.push(JSON.stringify(input.state));
    return result;
  };
  return saved;
}

describe('posel do výpravy, která mezitím skončí', () => {
  const late: Extract<JourneyCommand, { kind: 'messenger' }> = {
    kind: 'messenger',
    recruit: { ref: { villageId: 'lhota', personId: 1 }, lord: false, strength: 0.4, fight: 0 },
    to: { villageId: 'brod', name: 'Brod', cell: EAST, pos: { x: 5, z: 5 } },
    mail: {
      villageId: 'brod',
      ref: 'm1',
      body: {
        kind: 'order-ready',
        ready: { villageId: 'lhota', name: 'Lhota', good: 'tools', amount: 5 },
      },
    },
    postDay: SUMMER + 90,
  };

  it('záměr zapsaný během dopočtu za koncem výpravy – konec se neuloží, posel je doma a zprávu donese pošta', async () => {
    const s = await setup();
    s.villages.records.set('brod', {
      ...s.villages.records.get('lhota')!,
      id: 'brod',
      name: 'Brod',
    });
    const start = journey({ recruits: [] });
    const end = stepJourney(start, start.tick + 5000, [], WHOLE).state.tick;
    await s.journeys.create(start);
    // dopočet přečetl záměry dřív, než ves zapsala posla (souběh)
    const read = s.journeys.intentsAfter.bind(s.journeys);
    let race = true;
    s.journeys.intentsAfter = async (id, tick) => {
      const seen = await read(id, tick);
      if (race) {
        race = false;
        await s.journeys.addIntent('j1', { tick: end + 40, byPlayer: 'pa', body: late });
      }
      return seen;
    };
    const nowMs = msOfTick(end + 10, world);
    expect((await stepJourneys(s.deps, { nowMs })).map((r) => r.outcome)).toEqual(['stale']);
    expect((await stored(s.journeys)).phase).not.toBe('done');
    expect((await stepJourneys(s.deps, { nowMs })).map((r) => r.outcome)).toEqual(['saved']);
    expect((await stored(s.journeys)).phase).toBe('done');
    const events = s.villages.inbox.events;
    expect(events).toContainEqual(
      expect.objectContaining({
        villageId: 'lhota',
        body: expect.objectContaining({ kind: 'away-ends', refId: 'j1', personIds: [1] }),
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ villageId: 'brod', day: SUMMER + 90, body: late.mail.body }),
    );
  });
});

describe('stepJourneys', () => {
  const whole = stepJourney(journey(), END, [], WHOLE);
  const homeward = stepJourney(journey(), END, [{ ...HOMEWARD, seq: 1 }], WHOLE);

  it('výjezd dojede, počká a sám se vrátí přes kola s restartem = vcelku; návrat jednou', async () => {
    expect(whole.state.phase).toBe('done');
    const { deps, journeys, villages, notices } = await setup();
    await journeys.create(journey());
    const first = await rounds(deps, LAUNCH + 1, LAUNCH + 801);
    expect(first).toContain('computed');
    expect((await stored(journeys)).phase).toBe('out');
    // „restart“: nové porty (zámek, mapy, rody), stejné úložiště
    const restarted = { ...(await setup()).deps, journeys, villages, notices };
    await rounds(restarted, LAUNCH + 805, END);
    expect(JSON.stringify(await stored(journeys))).toBe(JSON.stringify(whole.state));
    expect(journeys.saves).toBeLessThan((END - LAUNCH) / 4 / 5);
    expect(villages.inbox.events.map((e) => e.body)).toEqual(
      whole.villageEvents.map((e) => e.body),
    );
    expect(villages.inbox.events.map((e) => e.body.kind)).toEqual(['away-ends']);
    expect(notices.notices.map((n) => n.kind)).toEqual(['journey-returned']);
    expect(await journeys.active()).toEqual([]);
  });

  it.each([1, 7])(
    'kola po %i taktech: s pamětí tytéž body i konec jako bez ní (= vcelku)',
    async (every) => {
      const runs: string[][] = [];
      for (const memory of [undefined, newCampaignMemory<JourneyState>()]) {
        const { deps, journeys } = await setup();
        await journeys.create(journey());
        await journeys.addIntent('j1', HOMEWARD);
        const saves = recordSaves(journeys);
        const used = { ...deps, ...(memory ? { memory } : {}) };
        const outcomes = await rounds(used, LAUNCH + 1, LAUNCH + 800, every);
        expect(outcomes).toContain('computed');
        expect(JSON.stringify(await stored(journeys))).toBe(JSON.stringify(homeward.state));
        // skončený výjezd z paměti zmizí (stav i co četl)
        expect(memory?.states.size ?? 0).toBe(0);
        expect(memory?.needs.size ?? 0).toBe(0);
        runs.push(saves);
      }
      expect(runs[1]).toEqual(runs[0]);
    },
  );

  // kola bez paměti staví jemnou mřížku pochodu (2,5 m) v každém kole znovu
  describe('znalost rodu (Úloha 10)', { timeout: 30_000 }, () => {
    const crossing = (): JourneyState => journey({ order: { kind: 'cross', cell: EAST } });
    const wholeCross = stepJourney(crossing(), END, [], WHOLE);

    it('po dojetí na cizí mapu je znalost v úložišti rodu a bod nemá nedoručenou schránku', async () => {
      const { deps, journeys, knowledge } = await setup();
      await journeys.create(crossing());
      await rounds(deps, LAUNCH + 1, LAUNCH + 1200);
      const seen = (await stored(journeys)).seen!['1,0']!;
      expect(await knowledge.of('h-pa', EAST)).toEqual(seen);
      expect(await knowledge.cellsOf('h-pa')).toEqual([EAST]);
      // cizí rod nic nevidí
      expect(await knowledge.of('h-pb', EAST)).toBeNull();
      expect(await knowledge.cellsOf('h-pb')).toEqual([]);
      expect((await journeys.checkpoint('j1'))?.outbox).toBeNull();
    });

    it('znalost mapy je i zpráva rodu o mapě (travel) se dnem bodu a snímkem sídla; pád a doručení znovu nic nezmění', async () => {
      const { deps, journeys } = await setup();
      const reports = new InMemoryWorldReports();
      reports.settlements.push({
        cell: EAST,
        houseId: 'h-pb',
        villages: [{ id: 'v-east', name: 'Východov', asleep: false }],
      });
      const withReports = {
        ...deps,
        worldReports: reports,
        worldDirectory: { entriesOf: () => Promise.resolve([]) },
      };
      await journeys.create(crossing());
      await rounds(withReports, LAUNCH + 1, END);
      const written = await reports.ofHouse('h-pa');
      const east = written.find((r) => r.cell.x === EAST.x && r.cell.y === EAST.y);
      expect(east).toMatchObject({
        source: 'travel',
        settlement: { houseId: 'h-pb', villages: [{ name: 'Východov' }] },
      });
      expect(east!.day).toBeGreaterThan(0);
      expect(await reports.ofHouse('h-pb')).toEqual([]);
      // totéž doručit podruhé (pád po doručení) – nic se nezmění
      const before = JSON.stringify(written);
      await reports.merge('h-pa', written);
      expect(JSON.stringify(await reports.ofHouse('h-pa'))).toBe(before);
    });

    it('bez úložiště zpráv se výjezd chová beze změny (znalost se zapíše, zprávy ne)', async () => {
      const { deps, journeys, knowledge } = await setup();
      await journeys.create(crossing());
      await rounds(deps, LAUNCH + 1, END);
      expect(await knowledge.cellsOf('h-pa')).toEqual([EAST]);
    });

    it('na konci výjezdu je v úložišti totéž, co ve stavu výjezdu', async () => {
      const { deps, journeys, knowledge } = await setup();
      await journeys.create(crossing());
      await rounds(deps, LAUNCH + 1, END);
      expect((await stored(journeys)).phase).toBe('done');
      expect(await knowledge.of('h-pa', EAST)).toEqual(wholeCross.state.seen!['1,0']);
    });

    it('pád mezi uložením bodu a doručením znalosti – další kolo ji doručí; opakované doručení nic nezmění', async () => {
      const { deps, journeys, knowledge } = await setup();
      await journeys.create(crossing());
      let crashed = false;
      const merge = knowledge.merge.bind(knowledge);
      knowledge.merge = (houseId, cell, seen) => {
        if (crashed) return merge(houseId, cell, seen);
        crashed = true;
        return Promise.reject(new Error('spojení spadlo'));
      };
      const outcomes = await rounds(deps, LAUNCH + 1, END);
      expect(outcomes.filter((o) => o === 'failed')).toHaveLength(1);
      expect(await knowledge.of('h-pa', EAST)).toEqual(wholeCross.state.seen!['1,0']);
      // doručení téže schránky znovu (pád po doručení, před smazáním) – znalost se nemění
      const before = JSON.stringify(await knowledge.of('h-pa', EAST));
      const seen = wholeCross.state.seen!['1,0']!;
      await knowledge.merge('h-pa', EAST, seen);
      expect(JSON.stringify(await knowledge.of('h-pa', EAST))).toBe(before);
      expect((await journeys.checkpoint('j1'))?.outbox).toBeNull();
    });
  });

  it('svolání, které donesl posel, se otevře vazalovi – do schránky vsi nejde (plán 2026-12-06-groups, Úloha B9)', async () => {
    const s = await setup();
    await s.journeys.create(journey());
    await startWar(s);
    const [lord, vassal] = await warHouses(s);
    const war = (await s.wars.activeOf(lord))[0]!;
    const vassalages = new InMemoryVassalages();
    const v = await vassalages.create({
      lordHouseId: lord,
      vassalHouseId: vassal,
      terms: { service: { men: 1, days: 20 } },
      origin: 'negotiation',
      sinceAt: NOW,
      sinceDay: 0,
    });
    const dialogs = new InMemoryDialogs();
    const key = `summons:${v.id}:0`;
    const carried = (await dialogs.openOnce(key, {
      playerId: 'pb',
      kind: 'summons',
      refId: v.id,
      year: 501,
      body: {
        warId: war.id,
        warHouses: [...war.houses],
        vassalageId: v.id,
        lordHouseId: lord,
        vassalHouseId: vassal,
        targetVillageId: 'lhota',
        men: 1,
        days: 20,
      },
      status: 'carried',
    }))!;
    s.deps.summons = {
      dialogs,
      houses: s.houses,
      wars: s.wars,
      vassalages,
      notices: s.notices,
      villages: s.villages,
    };
    const state = await stored(s.journeys);
    const event = {
      villageId: 'brod',
      day: 7,
      ref: key,
      body: { kind: 'summons' as const, vassalageId: v.id, key },
    };
    await s.journeys.saveCheckpoint('j1', {
      fromTick: state.tick,
      seenIntents: 0,
      state,
      outbox: { villageEvents: [event], notices: [] },
    });
    await stepJourneys(s.deps, { nowMs: msOfTick(state.tick, world) });
    expect(await dialogs.byId(carried.id)).toMatchObject({
      status: 'open',
      body: { openedDay: 7 },
    });
    expect(s.notices.notices.filter((n) => n.kind === 'summons-open')).toMatchObject([
      { playerId: 'pb', gameDay: 7, payload: { men: 1, targetName: 'Lhota' } },
    ]);
    expect(s.villages.inbox.events.filter((e) => e.body.kind === 'summons')).toEqual([]);
  });

  it('pád po doručení, před smazáním schránky – upozornění o návratu právě jednou', async () => {
    const { deps, journeys, notices } = await setup();
    await journeys.create(journey());
    let crashed = false;
    const clear = journeys.clearOutbox.bind(journeys);
    journeys.clearOutbox = (id, tick) => {
      if (crashed) return clear(id, tick);
      crashed = true;
      return Promise.reject(new Error('spojení spadlo'));
    };
    const outcomes = await rounds(deps, LAUNCH + 1, END);
    expect(outcomes).toContain('failed');
    expect(notices.notices.map((n) => n.kind)).toEqual(['journey-returned']);
  });

  it('druhé kolo pokračuje od zapamatovaného stavu', async () => {
    const { deps, journeys } = await setup();
    // stojící skupina – jedoucí by se ukládala každé kolo (D34)
    await journeys.create(journey({ order: STAND }));
    const memory = newCampaignMemory<JourneyState>();
    const used = { ...deps, memory };
    const round = async (tick: number): Promise<string[]> => {
      const nowMs = msOfTick(tick, world);
      return (await stepJourneys(used, { nowMs })).map((r) => r.outcome);
    };
    expect(await round(LAUNCH + 4)).toEqual(['computed']);
    const memo = memory.states.get('j1')!;
    expect(memo.state.tick).toBe(LAUNCH + 4);
    // značka v zapamatovaném stavu – další kolo počítá od něj, ne znovu od kontrolního bodu
    memory.states.set('j1', { ...memo, state: { ...memo.state, leaderName: 'Z paměti' } });
    expect(await round(LAUNCH + 8)).toEqual(['computed']);
    expect(memory.states.get('j1')!.state).toMatchObject({
      tick: LAUNCH + 8,
      leaderName: 'Z paměti',
    });
    expect((await stored(journeys)).tick).toBe(LAUNCH);
  });

  it('jedoucí skupina se ukládá každé kolo; stojící až po CHECKPOINT_TICKS (D34)', async () => {
    const riding = await setup();
    await riding.journeys.create(journey());
    const rideSaves = recordSaves(riding.journeys);
    await rounds(riding.deps, LAUNCH + 4, LAUNCH + 20);
    expect(rideSaves).toHaveLength(5);
    expect((await stored(riding.journeys)).tick).toBe(LAUNCH + 20);

    const standing = await setup();
    await standing.journeys.create(journey({ order: STAND }));
    const standSaves = recordSaves(standing.journeys);
    await rounds(standing.deps, LAUNCH + 4, LAUNCH + 36);
    expect(standSaves).toHaveLength(0);
    await rounds(standing.deps, LAUNCH + 40, LAUNCH + 40);
    expect(standSaves).toHaveLength(1);
  });

  it('záměr „go“ u stojící skupiny se uloží v kole, kdy se uplatní (D34)', async () => {
    const { deps, journeys } = await setup();
    await journeys.create(journey({ order: STAND }));
    const saves = recordSaves(journeys);
    await rounds(deps, LAUNCH + 4, LAUNCH + 8);
    expect(saves).toHaveLength(0);
    await journeys.addIntent('j1', {
      tick: LAUNCH + 12,
      byPlayer: 'pa',
      body: { kind: 'go', pos: { x: 305, z: 5 } },
    });
    await rounds(deps, LAUNCH + 12, LAUNCH + 12);
    expect(saves).toHaveLength(1);
    const group = (await stored(journeys)).groups[0]!;
    expect(group.goal?.pos).toEqual({ x: 305, z: 5 });
  });

  it.each(['schránka vsi', 'upozornění'])(
    'pád mezi uložením bodu a doručením (%s) – další kolo doručí návrat i upozornění právě jednou',
    async (failing) => {
      const { deps, journeys, villages, notices } = await setup();
      await journeys.create(journey());
      await journeys.addIntent('j1', HOMEWARD);
      let crashed = false;
      const crash = (): Promise<never> => {
        crashed = true;
        return Promise.reject(new Error('spojení spadlo'));
      };
      if (failing === 'schránka vsi') {
        const post = villages.inbox.post.bind(villages.inbox);
        villages.inbox.post = (event) => (crashed ? post(event) : crash());
      } else {
        const post = notices.post.bind(notices);
        notices.post = (notice) => (crashed ? post(notice) : crash());
      }
      const outcomes = await rounds(deps, LAUNCH + 1, LAUNCH + 800);
      expect(outcomes.filter((o) => o === 'failed')).toHaveLength(1);
      const point = await journeys.checkpoint('j1');
      expect(point?.state.phase).toBe('done');
      expect(point?.outbox).toBeNull();
      expect(villages.inbox.events.map((e) => e.body)).toEqual(
        homeward.villageEvents.map((e) => e.body),
      );
      expect(villages.inbox.events.map((e) => e.body.kind)).toEqual(['away-ends']);
      expect(notices.notices.map((n) => n.kind)).toEqual(['journey-returned']);
      expect(await journeys.active()).toEqual([]);
    },
  );

  it('vjezd na mapu rodu ve válce skupinu domů nepošle – počká tam a vrátí se sama (groups.md, bod 8)', async () => {
    const s = await setup();
    await startWar(s);
    const start = journey({ order: { kind: 'cross', cell: EAST } });
    const crossed = firstTickOn(start, EAST, LAUNCH + 1000);
    await s.journeys.create(start);
    await rounds(s.deps, LAUNCH + 1, crossed + 40);
    expect((await stored(s.journeys)).groups.map((g) => g.cell)).toEqual([EAST]);
    await rounds(s.deps, crossed + 44, END);
    expect(queued(s.journeys)).toEqual([]);
    const back = await stored(s.journeys);
    expect(back.phase).toBe('done');
    expect(s.notices.notices.map((n) => n.kind)).toEqual(['journey-returned']);
  });

  describe('playerSeesChange', () => {
    const base = (): JourneyState => journey({ order: STAND });
    const changed = (edit: (s: JourneyState) => void): JourneyState => {
      const s = structuredClone(base());
      edit(s);
      return s;
    };

    it('beze změny ne; jen horseWork, arrivedTick nebo kůň člena ano', () => {
      expect(playerSeesChange(base(), structuredClone(base()), [])).toBe(false);
      const work = {
        kind: 'saddle' as const,
        groomId: null,
        riders: [1],
        fromTick: LAUNCH,
        untilTick: LAUNCH + 20,
        pen: { x: 1, z: 2 },
      };
      const edits: ((s: JourneyState) => void)[] = [
        (s) => (s.parties[0]!.horseWork = work),
        (s) => (s.parties[0]!.arrivedTick = LAUNCH + 9),
        (s) => {
          s.members[1]!.horse = 'led';
          s.members[1]!.mounted = false;
        },
      ];
      for (const edit of edits) expect(playerSeesChange(base(), changed(edit), [])).toBe(true);
    });

    it('lov (plán 2026-11-22-hunting, Úloha 9): zvíře, konec souboje, odnos, útočníci a lovící skupina', () => {
      // výprava s lovem: zvíře venku, osoba 1 útočí
      const hunting = (): JourneyState => {
        const s = journey({ order: STAND, hunt: HUNT_START });
        const f = s.hunt!.fight;
        releaseQuarry(f, s.hunt!.out, LAUNCH);
        addHunters(f, [{ ...STRIKER, personId: 1 }], LAUNCH);
        return s;
      };
      const edit = (change: (s: JourneyState) => void): JourneyState => {
        const s = structuredClone(hunting());
        change(s);
        return s;
      };
      expect(playerSeesChange(hunting(), structuredClone(hunting()), [])).toBe(false);
      const edits: ((s: JourneyState) => void)[] = [
        (s) => (s.hunt!.fight.quarry.pos = { x: -94, z: 5 }),
        (s) => (s.hunt!.fight.quarry.state = 'stand'),
        (s) => (s.hunt!.fight.quarry.hits = 1),
        (s) => (s.hunt!.fight.outcome = 'killed'),
        (s) => (s.hunt!.beaters.end = { tick: LAUNCH + 9, at: { x: -60, z: 5 }, carry: true }),
        (s) => (s.hunt!.fight.hunters[0]!.state = 'fight'),
        (s) => (s.hunt!.fight.hunters[0]!.hits = 2),
        (s) => (s.hunt!.fight.hunters[0]!.left = true),
        (s) => (s.parties[0]!.hunting = true),
        (s) => delete s.hunt,
      ];
      for (const change of edits) expect(playerSeesChange(hunting(), edit(change), [])).toBe(true);
      // lov přibyl (bez záměru – výprava ho dostala při založení)
      expect(playerSeesChange(journey({ order: STAND }), hunting(), [])).toBe(true);
      // honci jdou – jejich poloha je funkce taktu, bod kvůli nim nečeká
      expect(
        playerSeesChange(
          hunting(),
          edit((s) => (s.hunt!.fight.tick += 4)),
          [],
        ),
      ).toBe(false);
    });
  });

  it('utíkající zvíře uloží bod každé kolo; skryté v lese až po CHECKPOINT_TICKS (plán 2026-11-22-hunting, Úloha 9)', async () => {
    const { deps, journeys } = await setup();
    await journeys.create(journey({ recruits: [], order: STAND, hunt: HUNT_START }));
    const hidden = recordSaves(journeys);
    await rounds(deps, LAUNCH + 4, LAUNCH + 36);
    expect(hidden).toHaveLength(0);
    // honci u dveří lesa – zvíře vyběhne a běží 40 m ven
    const arrive = (await stored(journeys)).hunt!.beaters.arriveTick;
    await rounds(deps, LAUNCH + 40, arrive);
    const running = recordSaves(journeys);
    await rounds(deps, arrive + 4, arrive + 24);
    const quarries = running.map((s) => (JSON.parse(s) as JourneyState).hunt!.fight.quarry);
    expect(quarries).toHaveLength(6);
    expect(new Set(quarries.map((q) => q.pos.x)).size).toBe(6);
    expect(quarries.every((q) => q.state === 'flee')).toBe(true);
  });

  it('chyba jednoho výjezdu nezastaví ostatní; výjezd s cizím zámkem se přeskočí', async () => {
    const { deps, journeys, lock } = await setup();
    // každá výprava jiného hráče – z jedné vsi smí hráč mít jednu běžící
    for (const id of ['bad', 'busy', 'good']) await journeys.create(journey({ id, playerId: id }));
    journeys.rows.get('bad')!.state = '{"zkažený": true}';
    lock.held.add('busy');
    const results = await stepJourneys(deps, { nowMs: msOfTick(LAUNCH + 41, world) });
    expect(results.map((r) => [r.journeyId, r.outcome])).toEqual([
      ['bad', 'failed'],
      ['busy', 'busy'],
      ['good', 'saved'],
    ]);
    expect((await stored(journeys, 'good')).tick).toBe(LAUNCH + 41);
  });

  it('domovská ves zanikla – výjezd skončí bez událostí a nečeká na ni navždy', async () => {
    const { deps, journeys, villages, notices } = await setup();
    await journeys.create(journey({ home: { ...HOME, villageId: 'zanikla' } }));
    const outcomes = await rounds(deps, LAUNCH + 1, LAUNCH + 401);
    expect(outcomes).not.toContain('failed');
    expect((await stored(journeys)).phase).toBe('done');
    expect(villages.inbox.events).toEqual([]);
    expect(notices.notices).toEqual([]);
    expect(await journeys.active()).toEqual([]);
  });

  it('skončená výprava ukončí ohlášení průchodu navázaná na ni; jiná výprava a čekající zůstanou (war.md – Pohyb)', async () => {
    const { deps, journeys } = await setup();
    const passages = new InMemoryPassages();
    deps.passages = passages;
    const base = {
      toHouseId: 'h-pb',
      cells: [EAST],
      etaDay: SUMMER,
      message: '',
      announcedAt: NOW,
      announcedDay: SUMMER,
    };
    for (const fromHouseId of ['h-pa', 'h-pc', 'h-pd'])
      await passages.announce({ ...base, fromHouseId });
    await passages.bindToJourney('h-pa', 'j1');
    await passages.bindToJourney('h-pc', 'jiná');
    await journeys.create(journey({ home: { ...HOME, villageId: 'zanikla' } }));
    // výprava ještě běží – ohlášení platí
    await rounds(deps, LAUNCH + 1, LAUNCH + 1);
    expect((await stored(journeys)).phase).not.toBe('done');
    expect(passages.rows.map((p) => p.voidedAt)).toEqual([null, null, null]);
    await rounds(deps, LAUNCH + 5, LAUNCH + 401);
    expect((await stored(journeys)).phase).toBe('done');
    expect(passages.rows.map((p) => [p.journeyId, p.voidedAt !== null])).toEqual([
      ['j1', true],
      ['jiná', false],
      [null, false],
    ]);
  });

  it('pád mezi uložením konce výpravy a ukončením ohlášení – další kolo ho ukončí', async () => {
    const { deps, journeys } = await setup();
    const passages = new InMemoryPassages();
    await passages.announce({
      fromHouseId: 'h-pa',
      toHouseId: 'h-pb',
      cells: [EAST],
      etaDay: SUMMER,
      message: '',
      announcedAt: NOW,
      announcedDay: SUMMER,
    });
    await passages.bindToJourney('h-pa', 'j1');
    await journeys.create(journey({ home: { ...HOME, villageId: 'zanikla' } }));
    // první kola bez ohlášení (pád před `voidOfJourney`); schránka bodu zůstala nedoručená
    await rounds(deps, LAUNCH + 1, LAUNCH + 401);
    expect((await stored(journeys)).phase).toBe('done');
    expect(passages.rows[0]?.voidedAt).toBeNull();
    journeys.rows.get('j1')!.outbox = JSON.stringify({ villageEvents: [], notices: [] });
    deps.passages = passages;
    await rounds(deps, LAUNCH + 405, LAUNCH + 405);
    expect(passages.rows[0]?.voidedAt).not.toBeNull();
  });

  it('domovská ves v archivu (Začít znovu) – záznam zůstal, den stojí – výjezd skončí bez událostí', async () => {
    const { deps, journeys, villages, notices } = await setup();
    // sídlo Lhoty je v archivu: záznam vsi zůstal, ale worker ji dál nedopočítá – den stojí před
    // druhým dnem výjezdu
    villages.records.set('lhota', {
      ...villages.records.get('lhota')!,
      state: { ...HOME_STATE, lastDay: SUMMER - 1 },
    });
    villages.archivedSettlements.add('s-lhota');
    await journeys.create(journey());
    const outcomes = await rounds(deps, LAUNCH + 1, LAUNCH + 401);
    expect(outcomes).not.toContain('failed');
    expect((await stored(journeys)).phase).toBe('done');
    expect(villages.inbox.events).toEqual([]);
    expect(notices.notices).toEqual([]);
    expect(await journeys.active()).toEqual([]);
  });

  it.each([
    ['vymřelá', { extinctDay: SUMMER - 1 }],
    ['opuštěná', { abandonedDay: SUMMER - 1 }],
  ])('%s ves na mapě skupiny je hotová – výjezd se nezasekne (Ruling 40)', async (_name, mark) => {
    const { deps, journeys, villages } = await setup();
    // spící ves je první na domovské mapě; její den stojí daleko před dneškem
    villages.records.set('spici', {
      id: 'spici',
      settlementId: 's-spici',
      name: 'Spící',
      state: village([], [], { lastDay: SUMMER - 1, ...mark }),
      version: 1,
    });
    const cells: JourneyCells = {
      mapOf: () => Promise.resolve({ ...MEADOW, villageIds: ['spici', 'lhota'] }),
      villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
    };
    await journeys.create(journey());
    const outcomes = await rounds({ ...deps, cells }, LAUNCH + 1, LAUNCH + 801);
    expect(outcomes).not.toContain('waiting');
    expect(outcomes).toContain('computed');
    expect((await stored(journeys)).phase).toBe('out');
  });

  it('ves bez značky se starým dnem dál skupinu zdrží', async () => {
    const { deps, journeys, villages } = await setup();
    villages.records.set('zivy', {
      id: 'zivy',
      settlementId: 's-zivy',
      name: 'Živý',
      state: village([], [], { lastDay: SUMMER - 1 }),
      version: 1,
    });
    const cells: JourneyCells = {
      mapOf: () => Promise.resolve({ ...MEADOW, villageIds: ['zivy', 'lhota'] }),
      villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
    };
    await journeys.create(journey());
    const outcomes = await rounds({ ...deps, cells }, LAUNCH + 1, LAUNCH + 801);
    expect(outcomes.at(-1)).toBe('waiting');
  });

  it('ves, která jen čeká na dopočet (sídlo není v archivu), výjezd neukončí', async () => {
    const { deps, journeys, villages } = await setup();
    villages.records.set('lhota', {
      ...villages.records.get('lhota')!,
      state: { ...HOME_STATE, lastDay: SUMMER - 1 },
    });
    await journeys.create(journey());
    const outcomes = await rounds(deps, LAUNCH + 1, LAUNCH + 401);
    expect(outcomes.at(-1)).toBe('waiting');
    expect((await stored(journeys)).phase).toBe('out');
  });

  // Pojistka: výsledek (přes okraj nepřejde, bez znalosti a války) dává doména; aserce znalosti a
  // války by prošly i bez stráží v kroku workeru. Test pevně hlídá jen to, že se mapa bere
  // z krajiny vsi a ne z políčka světa.
  it('výprava místní mřížky (lov odříznutého nováčka): mapa jen místní cestou, přes okraj nepřejde, znalost ani válka', async () => {
    const s = await setup();
    await startWar(s);
    const villageMaps: string[] = [];
    let worldMaps = 0;
    let wars = 0;
    s.deps.cells = {
      // políčko světa se stejnými čísly je cizí mapa (rod `pb` na EAST, sídlo `pa` na (0, 0))
      mapOf: () => {
        worldMaps++;
        return Promise.reject(new Error('políčko světa'));
      },
      villageMapOf: (villageId) => {
        villageMaps.push(villageId);
        return Promise.resolve(MEADOW);
      },
    };
    s.deps.wars = {
      activeOf: (houseId) => {
        wars++;
        return s.wars.activeOf(houseId);
      },
    };
    await s.journeys.create(journey({ localGrid: true }));
    await s.journeys.addIntent('j1', {
      ...SECOND_EAST,
      body: { ...SECOND_EAST.body, people: [1, 2] },
    });
    const outcomes = await rounds(s.deps, LAUNCH, LAUNCH + 400);
    expect(outcomes).not.toContain('failed');
    const state = await stored(s.journeys);
    expect(state.localGrid).toBe(true);
    expect(state.groups.length).toBeGreaterThan(0);
    for (const g of state.groups) expect(g.cell).toEqual(HOME.cell);
    expect(worldMaps).toBe(0);
    expect(new Set(villageMaps)).toEqual(new Set(['lhota']));
    expect(wars).toBe(0);
    expect(s.knowledge.merges).toBe(0);
  });
});
