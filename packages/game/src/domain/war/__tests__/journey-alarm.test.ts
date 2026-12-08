import { describe, expect, it } from 'vitest';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import type { NewVillageEvent } from '../../village/core/inbox';
import type { Person, VillageState } from '../../village/types';
import type { AlarmOwner } from '../alarm-types';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { journeyAlarmHost } from '../journey-alarm';
import { raidHostOf } from '../journey-raid';
import type {
  JourneyAlarmBody,
  JourneyIntent,
  JourneyState,
  JourneyStep,
  VillageTarget,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { land, palisade } from './battle-fixtures';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Varování, posel a útěk před skupinou výpravy (groups.md – body 9 a 14; plán 2026-12-06-groups –
// Úloha B5, Rozhodnutí plánu 14): ves rodu ve válce (nebo ves, na kterou skupina útočí) skupinu
// spatří, vesničan doběhne domů (`army-warned`) a ves pošle posla nebo uteče do lesa či hradiště
// jako před tažením – varování žije ve výpravě útočníka (`JourneyState.alarm`), volby obránce jdou
// jako záměry do jeho výpravy.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
/** Hájek 4 × 4 políčka krajiny (x 750–810 m, z 30–90 m) – les pro útěk. */
const grove = (tx: number, ty: number): boolean => tx >= 114 && tx <= 117 && ty >= 66 && ty <= 69;
const KNEZICE_MAP: CampaignMap = {
  landscape: land(grove),
  obstacles: null,
  villageIds: ['knezice'],
};
const HILLFORT_MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: ['hradec'] };
const T: VillageTarget = {
  kind: 'village',
  villageId: 'knezice',
  name: 'Kněžice',
  cell: CELL,
  pos: { x: 800, z: -20 },
  houseId: 'h2',
};

const man = (id: number, age = 30): Person => kin({ id, age, sex: 'male' }, SUMMER);

/** Kněžice (rod h2): dům u (800, 0), vojvoda 1, muž 4, žena a dítě; postoj útěk. */
function knezice(): VillageState {
  const v = village(
    [
      { ...kin({ id: 1, age: 35, sex: 'male', spouse: 2 }, SUMMER), line: true },
      kin({ id: 2, age: 30, sex: 'female', spouse: 1 }, SUMMER),
      kin({ id: 3, age: 5, sex: 'male', mother: 2, father: 1 }, SUMMER),
      kin({ id: 4, age: 20, sex: 'male' }, SUMMER),
    ],
    [{ ...dwelling(1), position: { x: 800, z: 0, rotation: 0 } }],
    { lastDay: SUMMER, storesKg: 300, defense: { stance: 'flee' } },
  );
  return v;
}

const VILLAGES: Record<string, VillageState> = {
  lhota: village([man(1, 40), man(2), man(3)], undefined, { lastDay: SUMMER }),
  knezice: knezice(),
  hradec: village([man(1, 40)], [], { lastDay: SUMMER, fortifications: [palisade(true)] }),
};

const PLAYER_OWNER: AlarmOwner = { playerId: 'p2', npc: false, houseId: 'h2', lordId: 1 };
const NPC_OWNER: AlarmOwner = { playerId: null, npc: true, houseId: 'h2' };

/** Svět: Kněžice na mapě (1,0), hradiště Hradec na (2,0); rody ve válce `enemies`. */
function worldOf(
  enemies: string[],
  owner: AlarmOwner = PLAYER_OWNER,
  extra: Partial<CampaignWorld> = {},
): CampaignWorld {
  return {
    clock,
    landscapeOf: (cell) =>
      cell.x === 1 && cell.y === 0 ? KNEZICE_MAP : cell.x === 2 ? HILLFORT_MAP : MEADOW,
    villageAt: (id) => VILLAGES[id] ?? null,
    villageGone: (id) => !(id in VILLAGES),
    grids: new MarchGridMemo(),
    enemyHouses: new Set(enemies),
    alarmOf: (id) =>
      id === 'knezice'
        ? owner
        : id === 'lhota'
          ? { playerId: 'p1', npc: false, houseId: 'h1' }
          : { playerId: null, npc: true, houseId: 'h2' },
    watcherOf: (id) => (id === 'knezice' ? { playerId: 'p2', name: 'Kněžice' } : null),
    villageNameOf: (id) => (id === 'knezice' ? 'Kněžice' : id === 'hradec' ? 'Hradec' : null),
    ...extra,
  };
}

/** Výprava `j1` (lidé 1–3 Lhoty) stojí na mapě Kněžic 100 m od domu – v dohledu vsi. */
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
    g.pos = { x: 700, z: 0 };
    g.goal = null;
    g.arrived = true;
  }
  return s;
}

/** Záměr obránce (hráč `by`) do výpravy útočníka. */
function alarm(tick: number, alarmBody: JourneyAlarmBody, by = 'p2'): JourneyIntent {
  return { tick, seq: 1, byPlayer: by, body: { kind: 'alarm', alarm: alarmBody } };
}

const flee = (tick: number, by?: string): JourneyIntent =>
  alarm(tick, { kind: 'alarm-flee', village: 'knezice', mode: 'forest' }, by);

const warned = (step: JourneyStep): JourneyStep['notices'] =>
  step.notices.filter((n) => n.kind === 'army-warned');

const kinds = (events: readonly NewVillageEvent[], villageId = 'knezice'): string[] =>
  events.filter((e) => e.villageId === villageId).map((e) => e.body.kind);

/** Po kouscích `every` taktů přes JSON (kontrolní bod) do `toTick`. */
function inChunks(
  start: JourneyState,
  toTick: number,
  every: number,
  intents: readonly JourneyIntent[],
  w: CampaignWorld,
): { state: JourneyState; events: NewVillageEvent[]; notices: JourneyStep['notices'] } {
  let state = start;
  const events: NewVillageEvent[] = [];
  const notices: JourneyStep['notices'] = [];
  while (state.tick < toTick && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(toTick, state.tick + every), intents, w);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    notices.push(...step.notices);
    state = JSON.parse(JSON.stringify(step.state)) as JourneyState;
  }
  return { state, events, notices };
}

describe('varování vsi před skupinou (groups.md – bod 9, Rozhodnutí plánu 14)', () => {
  it('za války ves skupinu spatří – majitel dostane army-warned jednou, ves signál hrozby', () => {
    const step = stepJourney(journey(), LAUNCH + 20, [], worldOf(['h2']));
    expect(step.waiting).toBeNull();
    expect(step.state.alarm?.villages).toMatchObject([
      { villageId: 'knezice', by: 'lord', owner: PLAYER_OWNER },
    ]);
    expect(warned(step)).toMatchObject([
      { playerId: 'p2', payload: { villageId: 'knezice', name: 'Kněžice', campaignId: 'j1' } },
    ]);
    expect(kinds(step.villageEvents)).toContain('threat-signal');
    // `foreign-army` z dohledu nahradil řetěz varování
    expect(step.notices.filter((n) => n.kind === 'foreign-army')).toEqual([]);
  });

  it('v míru ves nic nehlásí a varování ve výpravě nevznikne', () => {
    const step = stepJourney(journey(), LAUNCH + 20, [], worldOf([]));
    expect(step.state.alarm).toBeUndefined();
    expect(warned(step)).toEqual([]);
  });

  it('ves, na kterou skupina útočí, ji spatří i bez války', () => {
    const attack: JourneyIntent = {
      tick: LAUNCH + 1,
      seq: 1,
      byPlayer: 'p1',
      body: { kind: 'attack', target: T },
    };
    const step = stepJourney(journey(), LAUNCH + 20, [attack], worldOf([]));
    expect(step.state.alarm?.villages.map((v) => v.villageId)).toEqual(['knezice']);
    expect(warned(step)).toHaveLength(1);
  });

  it('obránce zvolí Ukrýt v lese – lidé odejdou do lesa (události jako u tažení)', () => {
    const run = inChunks(journey(), LAUNCH + 400, 400, [flee(LAUNCH + 5)], worldOf(['h2']));
    expect(run.state.alarm?.flights).toMatchObject([
      { villageId: 'knezice', mode: 'forest', status: 'hidden' },
    ]);
    expect(kinds(run.events)).toEqual(expect.arrayContaining(['refuge-depart', 'refuge-hidden']));
    // po kouscích přes kontrolní bod = vcelku
    const chunks = inChunks(journey(), LAUNCH + 400, 7, [flee(LAUNCH + 5)], worldOf(['h2']));
    expect(chunks.state.alarm).toEqual(run.state.alarm);
    expect(chunks.events).toEqual(run.events);
  });

  it('záměr varování od jiného než majitele vsi a rozkaz cizího hráče se zahodí', () => {
    const goHome: JourneyIntent = {
      tick: LAUNCH + 5,
      seq: 2,
      byPlayer: 'p2',
      body: { kind: 'home' },
    };
    const step = stepJourney(
      journey(),
      LAUNCH + 60,
      [flee(LAUNCH + 5, 'p3'), goHome],
      worldOf(['h2']),
    );
    expect(step.state.alarm?.flights ?? []).toEqual([]);
    expect(step.state.parties.every((p) => p.phase === 'out')).toBe(true);
  });

  it('NPC ves s hradištěm pána – správce pošle posla, do hradiště nestihnou, lidé do lesa', () => {
    const w = worldOf(['h2'], NPC_OWNER, {
      refugeHostsOf: (id) =>
        id === 'knezice' ? [{ villageId: 'hradec', cell: { x: 2, y: 0 } }] : [],
      domainOf: () => [],
    });
    const run = inChunks(journey(), LAUNCH + 40, 40, [], w);
    const av = run.state.alarm?.villages.find((v) => v.villageId === 'knezice');
    expect(av?.decided).toBe('steward');
    expect(run.state.alarm?.messengers).toMatchObject([
      { fromVillageId: 'knezice', toVillageId: 'hradec' },
    ]);
    // skupina stojí 100 m od vsi – do hradiště to nestihnou („Nestihnou to.“), správce volí les
    expect(run.state.alarm?.flights).toMatchObject([{ villageId: 'knezice', mode: 'forest' }]);
    expect(kinds(run.events)).toEqual(expect.arrayContaining(['messenger-out', 'refuge-depart']));
  });

  it('nájezd i hostitel varování výpravy čtou varování výpravy', () => {
    const state = stepJourney(journey(), LAUNCH + 20, [], worldOf(['h2'])).state;
    expect(journeyAlarmHost(state).alarm).toEqual(state.alarm);
    const raid = {
      id: 99,
      target: { villageId: 'knezice', cell: CELL, pos: T.pos },
      houseId: 'h2',
      parties: state.parties.map((p) => p.id),
      people: [1, 2, 3],
      openedTick: state.tick,
      loot: { foodKg: 0, herd: 0 },
      captives: [],
      discovered: [],
    };
    expect(raidHostOf(state, raid, null).alarm).toEqual(state.alarm);
  });
});

describe('chycený posel je zajatec výpravy (plán 2026-12-08-captives-forest-herds – Úloha 5)', () => {
  /** Kněžice ví o skupině a jejich posel (muž 4) běží těsně kolem ní k Hradci. */
  function withMessenger(): JourneyState {
    const s = stepJourney(journey(), LAUNCH + 20, [], worldOf(['h2'])).state;
    const at = s.groups[0]!;
    s.alarm!.messengers.push({
      refId: 'j1:m9',
      fromVillageId: 'knezice',
      personId: 4,
      toVillageId: 'hradec',
      mounted: false,
      status: 'running',
      departTick: s.tick - 10,
      cell: { ...at.cell },
      pos: { x: at.pos.x, z: at.pos.z + 5 },
      route: [{ x: 2, y: 0 }],
      leg: null,
      target: { cell: { x: 2, y: 0 }, pos: { x: 0, z: 0 } },
    });
    return s;
  }

  it('posel je člen výpravy se značkou captive na místě chycení; ves se to dozví z messenger-caught', () => {
    const start = withMessenger();
    const step = stepJourney(start, start.tick + 1, [], worldOf(['h2']));
    const captive = step.state.members.find((m) => m.captive !== undefined);
    const key = 'journey:j1:knezice:4';
    expect(captive).toMatchObject({
      ref: { villageId: 'knezice', personId: 4 },
      strength: 0,
      captive: {
        prisonerId: key,
        captorVillageId: 'lhota',
        home: { villageId: 'knezice', playerId: 'p2', houseId: 'h2' },
        person: { id: 4 },
      },
    });
    const caught = step.villageEvents.filter((e) => e.villageId === 'knezice');
    expect(caught.map((e) => e.body.kind)).toContain('messenger-caught');
    expect(caught.map((e) => e.body.kind)).not.toContain('captives-taken');
    expect(caught.find((e) => e.body.kind === 'messenger-caught')!.body).toMatchObject({
      fate: 'captured',
      captorVillageId: 'lhota',
      prisonerId: key,
    });
    expect(step.state.herd).toBeUndefined();
  });

  it('vcelku = po kouscích přes JSON', () => {
    const start = withMessenger();
    const whole = stepJourney(start, start.tick + 40, [], worldOf(['h2']));
    const parts = inChunks(start, start.tick + 40, 7, [], worldOf(['h2']));
    expect(parts.state).toEqual(whole.state);
    expect(parts.events).toEqual(whole.villageEvents);
  });
});
