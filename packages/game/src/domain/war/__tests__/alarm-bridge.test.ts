import { describe, expect, it } from 'vitest';
import { SURFACE_CODES, type Landscape, type StreamPoint } from '../../landscape';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import type { NewVillageEvent } from '../../village/core/inbox';
import { villageGate } from '../../village/people/departure';
import type { Bridge, Person, VillageState } from '../../village/types';
import { bridgeCutters, raidDefenders } from '../alarm-bridge';
import type { AlarmOwner } from '../alarm-types';
import type {
  CampaignMap,
  CampaignWorld,
  ReinforcementOrigin,
  UnitAdoption,
} from '../campaign-types';
import { defenderRoster } from '../defenders';
import { alarmTaken } from '../evacuation';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { journeyAlarmHost } from '../journey-alarm';
import type {
  BridgeTarget,
  JourneyIntent,
  JourneyRaid,
  JourneyState,
  JourneyStep,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { absentTicks, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Správce rozhodne o mostu (plán 2026-12-10-bridge-defence – Úloha 5; groups.md, řádky 36–38 – Martin
// 8. 12. 2026): ves, jejíž dřevěný most skupina seká, ho bez hráče brání jen tehdy, má-li most
// hodnotu (vede přes něj útěk do lesa či hradiště, nebo po něm přijdou posily) a ozbrojení muži vsi
// doma mají aspoň 1,5× sílu sekáčů – pošle je hráči vsi jako skupinu s Útokem na sekáče; jinak most
// nechá padnout. Jednou za výpravu útočníka a most.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const EAST = { x: 2, y: 0 };
const SIZE = 128;
/** Most přes potok v z = 0 (potok ve sloupci políček 64 – voda x ≈ 3–12 m, bez brodu). */
const ENDS: Bridge['ends'] = [
  [-6, 0],
  [21, 0],
];
/** Druhý most o 300 m severněji. */
const ENDS_NORTH: Bridge['ends'] = [
  [-6, 300],
  [21, 300],
];

/** Hustý les za potokem (x 540–645 m) a na našem břehu (x −660 až −555 m), z −60 až 75 m. */
const FOREST = {
  east: (tx: number, ty: number): boolean => tx >= 100 && tx <= 106 && ty >= 60 && ty <= 68,
  west: (tx: number, ty: number): boolean => tx >= 20 && tx <= 26 && ty >= 60 && ty <= 68,
};

/** Louka s potokem od jihu k severu přes celou mapu (bez brodu) a hustým lesem `forest`. */
function landOf(forest: (tx: number, ty: number) => boolean = () => false): Landscape {
  const stream: StreamPoint[] = [];
  for (let y = 0; y < SIZE; y++) {
    stream.push({ x: 64, y, halfWidthLeft: 0.3, halfWidthRight: 0.3, level: 0, shallow: false });
  }
  const surface = new Uint8Array(SIZE * SIZE);
  for (let ty = 0; ty < SIZE; ty++) {
    for (let tx = 0; tx < SIZE; tx++) {
      surface[ty * SIZE + tx] = forest(tx, ty) ? SURFACE_CODES.forest : SURFACE_CODES.meadow;
    }
  }
  return {
    size: SIZE,
    cellSizeM: 15,
    heights: new Float32Array(SIZE * SIZE),
    surface,
    fertility: new Uint8Array(SIZE * SIZE),
    villageSite: { x: 64, y: 64 },
    stream,
    obstacleLayer: null,
  };
}

const man = (id: number, age = 30): Person => kin({ id, age, sex: 'male' }, SUMMER);

/**
 * Kněžice (rod h2) na západním břehu: dvorec u (−100, 0), muži 1–6 (ozbrojení), žena 7; dřevěný most
 * 7 přes potok (a s `north` most 8 o 300 m dál).
 */
function knezice(opts: { kind?: Bridge['kind']; north?: boolean } = {}): VillageState {
  const v = village(
    [1, 2, 3, 4, 5, 6].map((id) => man(id)).concat(kin({ id: 7, age: 30, sex: 'female' }, SUMMER)),
    [{ ...dwelling(1), position: { x: -100, z: 0, rotation: 0 } }],
    { lastDay: SUMMER, storesKg: 300 },
  );
  v.bridges = [{ id: 7, kind: opts.kind ?? 'wood', ends: ENDS, builtDay: SUMMER - 400 }];
  if (opts.north) v.bridges.push({ id: 8, kind: 'wood', ends: ENDS_NORTH, builtDay: SUMMER - 400 });
  return v;
}

/** Síla vesničana Kněžic (`defenderRoster` – ozbrojený muž v letech obránce). */
const VILLAGER = defenderRoster(knezice(), SUMMER)[0]!.strength;

const PLAYER: AlarmOwner = { playerId: 'p2', npc: false, houseId: 'h2' };

interface WorldSpec {
  forest?: 'east' | 'west';
  owner?: AlarmOwner;
  /** Odkud ves čeká posily; null – nenačtené; chybí – svět bez posil. */
  reinforcements?: ReinforcementOrigin[] | null;
  state?: VillageState;
}

/** Svět: Kněžice na mapě (1,0) s potokem a mostem; vojvoda Kněžic není doma (rozhoduje správce). */
function worldOf(spec: WorldSpec = {}): CampaignWorld {
  const map: CampaignMap = {
    landscape: landOf(spec.forest ? FOREST[spec.forest] : undefined),
    obstacles: null,
    villageIds: ['knezice'],
  };
  const villages: Record<string, VillageState> = {
    lhota: village([man(1, 40), man(2), man(3), man(4)], undefined, { lastDay: SUMMER }),
    knezice: spec.state ?? knezice(),
  };
  const reinforcements = spec.reinforcements;
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? map : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
    alarmOf: (id) =>
      id === 'knezice' ? (spec.owner ?? PLAYER) : { playerId: 'p1', npc: false, houseId: 'h1' },
    villageNameOf: (id) => (id === 'knezice' ? 'Kněžice' : null),
    ...(reinforcements === undefined
      ? {}
      : { reinforcementsOf: (id: string) => (id === 'knezice' ? reinforcements : []) }),
  };
}

const target = (bridgeId = 7, pos = { x: -6, z: 0 }): BridgeTarget => ({
  kind: 'bridge',
  villageId: 'knezice',
  bridgeId,
  houseId: 'h2',
  cell: CELL,
  pos,
});

/** Výprava `j1` (lidé 1–4 Lhoty silou `strength`) stojí na mapě Kněžic u mostu. */
function journey(strength = VILLAGER, people = 3): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: Array.from({ length: people }, (_, i) => ({
        ref: { villageId: 'lhota', personId: i + 1 },
        lord: i === 0,
        strength,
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
    g.pos = { x: -60, z: 40 };
    g.goal = null;
    g.arrived = true;
  }
  return s;
}

const ATTACK: JourneyIntent = {
  tick: LAUNCH + 1,
  seq: 1,
  byPlayer: 'p1',
  body: { kind: 'attack', target: target() },
};

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  adoptions: UnitAdoption[];
  steps: JourneyStep[];
}

/** Po kouscích `every` taktů přes JSON (kontrolní bod) do `toTick`. */
function inChunks(
  start: JourneyState,
  toTick: number,
  every: number,
  intents: readonly JourneyIntent[],
  w: CampaignWorld,
): Run {
  let state = start;
  const events: NewVillageEvent[] = [];
  const adoptions: UnitAdoption[] = [];
  const steps: JourneyStep[] = [];
  while (state.tick < toTick && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(toTick, state.tick + every), intents, w);
    expect(step.waiting).toBeNull();
    steps.push(step);
    events.push(...step.villageEvents);
    adoptions.push(...(step.adoptions ?? []));
    state = JSON.parse(JSON.stringify(step.state)) as JourneyState;
  }
  return { state, events, adoptions, steps };
}

const defences = (r: Run): UnitAdoption[] =>
  r.adoptions.filter((a) => a.body.then?.kind === 'attack');

const decisions = (s: JourneyState): unknown =>
  s.alarm?.villages.find((v) => v.villageId === 'knezice')?.bridges;

const END = LAUNCH + 60;

describe('správce brání most s hodnotou od 1,5× síly (groups.md, řádky 36–38)', () => {
  it('les za mostem a 6 mužů proti 3 sekáčům → ozbrojení muži jdou jako skupina hráče s Útokem na sekáče', () => {
    const w = worldOf({ forest: 'east' });
    const run = inChunks(journey(), END, 60, [ATTACK], w);
    const all = defences(run);
    expect(all).toHaveLength(1);
    const a = all[0]!;
    const key = 'bridge-defence:j1:knezice:7';
    const gate = villageGate(knezice(), landOf(FOREST.east));
    expect(a).toMatchObject({ playerId: 'p2', villageId: 'knezice' });
    expect(a.body).toMatchObject({ kind: 'adopt', adoptId: key, cell: CELL, pos: gate });
    expect(a.body.then).toEqual({
      kind: 'attack',
      target: {
        kind: 'party',
        journeyId: 'j1',
        partyId: 0,
        playerId: 'p1',
        houseId: 'h1',
        villageId: 'lhota',
      },
      defends: { villageId: 'knezice', bridgeId: 7, threat: 'h1' },
    });
    // jen ozbrojení muži doma – žena ne; nic nenesou (ves je živí doma)
    expect(a.body.people.map((p) => p.recruit.ref)).toEqual(
      [1, 2, 3, 4, 5, 6].map((personId) => ({ villageId: 'knezice', personId })),
    );
    expect(a.body.people.every((p) => p.defence === key)).toBe(true);
    expect(a.body.people.every((p) => p.recruit.foodKg === undefined)).toBe(true);
    expect(a.body.people[0]!.home).toEqual({
      villageId: 'knezice',
      name: 'Kněžice',
      cell: CELL,
      pos: gate,
    });
    expect(decisions(run.state)).toEqual([
      { bridgeId: 7, tick: a.tick, defend: true, people: [1, 2, 3, 4, 5, 6] },
    ]);
  });

  it('obránci ten den ve vsi nejsou – útěk, posel ani nájezd je dnes nevezme podruhé', () => {
    const run = inChunks(journey(), END, 60, [ATTACK], worldOf({ forest: 'east' }));
    const taken = alarmTaken(journeyAlarmHost(run.state), 'knezice', run.state.day, clock);
    // žena 7 šla do lesa (správce se brání – neozbrojení do lesa), muži 1–6 na most
    expect([...taken.people].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const flight = run.state.alarm!.flights.flatMap((f) => f.people.map((p) => p.id));
    expect(flight).toEqual([7]);
    // den nato už to ves ví z `defence-joined` – tažení je dál neodečítá
    const next = alarmTaken(journeyAlarmHost(run.state), 'knezice', run.state.day + 1, clock);
    expect([...next.people]).toEqual([]);
  });

  it('bez hodnoty – les i útěk na straně vsi, posily žádné → most nechá padnout', () => {
    const run = inChunks(journey(), END, 60, [ATTACK], worldOf({ forest: 'west' }));
    expect(defences(run)).toEqual([]);
    expect(decisions(run.state)).toEqual([
      { bridgeId: 7, tick: expect.any(Number), defend: false },
    ]);
  });

  it('posily za mostem brání i bez lesa; posily z našeho břehu ne', () => {
    const east = inChunks(
      journey(),
      END,
      60,
      [ATTACK],
      worldOf({ reinforcements: [{ cell: EAST }] }),
    );
    expect(defences(east)).toHaveLength(1);
    const west = worldOf({ reinforcements: [{ cell: HOME.cell }] });
    const none = inChunks(journey(), END, 60, [ATTACK], west);
    expect(defences(none)).toEqual([]);
    expect(decisions(none.state)).toMatchObject([{ bridgeId: 7, defend: false }]);
  });

  it('posily nenačtené – takt čeká (MissingData), ne „bez hodnoty“', () => {
    const w = worldOf({ reinforcements: null });
    let state = journey();
    let waiting: JourneyStep['waiting'] = null;
    while (state.tick < END && waiting === null) {
      const step = stepJourney(state, state.tick + 1, [ATTACK], w);
      waiting = step.waiting;
      state = step.state;
    }
    expect(waiting?.villageIds).toContain('knezice');
    expect(decisions(state)).toBeUndefined();
  });

  it('slabší než 1,5× sekáčů → nebrání; přesně 1,5× → brání', () => {
    const w = worldOf({ reinforcements: [{ cell: EAST }] });
    // 6 mužů proti 3 sekáčům silou 1,4 vesničana: 6 < 1,5 × 4,2
    const weak = inChunks(journey(VILLAGER * 1.4), END, 60, [ATTACK], w);
    expect(defences(weak)).toEqual([]);
    expect(decisions(weak.state)).toMatchObject([{ bridgeId: 7, defend: false }]);
    // 6 mužů proti 3 sekáčům silou 4/3 vesničana: 6 = 1,5 × 4
    const exact = inChunks(journey((VILLAGER * 4) / 3), END, 60, [ATTACK], w);
    expect(defences(exact)).toHaveLength(1);
  });

  it('ves utíká celá (slabší než nepřítel) – doma nikdo ozbrojený, most nebrání', () => {
    const run = inChunks(journey(VILLAGER * 3), END, 60, [ATTACK], worldOf({ forest: 'east' }));
    // celá ves šla do lesa jednotkami (předání s klíčem útěku), na most nikdo
    expect(run.adoptions.map((a) => a.body.then?.kind)).toEqual(['enter']);
    expect(decisions(run.state)).toMatchObject([{ bridgeId: 7, defend: false }]);
  });

  it('NPC ves a ves bez hráče most nebrání', () => {
    for (const owner of [
      { playerId: null, npc: true, houseId: 'h2' },
      { playerId: null, npc: false, houseId: 'h2' },
    ]) {
      const run = inChunks(journey(), END, 60, [ATTACK], worldOf({ forest: 'east', owner }));
      expect(defences(run)).toEqual([]);
      expect(decisions(run.state)).toMatchObject([{ bridgeId: 7, defend: false }]);
    }
  });

  it('vlastní most (Martin 11. 12. 2026) – ves rodu útočníka ho nebrání ani nevaruje, sekají ho její lidé', () => {
    const owner = { playerId: 'p1', npc: false, houseId: 'h1' };
    const w = worldOf({ forest: 'east', owner });
    const run = inChunks(journey(), END, 60, [ATTACK], w);
    expect(defences(run)).toEqual([]);
    expect(decisions(run.state)).toBeUndefined();
    expect(run.state.alarm).toBeUndefined();
    expect(
      run.events.filter((e) => e.villageId === 'knezice' && e.body.kind !== 'bridge-cut'),
    ).toEqual([]);
    // po kouscích i vcelku stejně
    const whole = inChunks(journey(), END, END, [ATTACK], w);
    expect(whole.state).toEqual(run.state);
  });

  it('kamenný most a most, který výprava už přesekala → nic', () => {
    const stone = worldOf({ forest: 'east', state: knezice({ kind: 'stone' }) });
    const run = inChunks(journey(), END, 60, [ATTACK], stone);
    expect(defences(run)).toEqual([]);
    expect(decisions(run.state)).toBeUndefined();
    const fell = journey();
    fell.bridgeCuts = [{ villageId: 'knezice', bridgeId: 7, done: 50, fell: true }];
    const cut = inChunks(fell, END, 60, [ATTACK], worldOf({ forest: 'east' }));
    expect(defences(cut)).toEqual([]);
    expect(decisions(cut.state)).toBeUndefined();
  });
});

describe('kdo rozhoduje (Review Focus 3)', () => {
  /** Vojvoda Kněžic (muž 1) je doma – ves se ptá, zda je hráč u hry. */
  const LORD: AlarmOwner = { ...PLAYER, lordId: 1 };

  it('hráč u hry – správce nic nepošle ani nezapíše; přítomnost propadne → rozhodne v tom taktu', () => {
    const w = worldOf({ forest: 'east', owner: LORD });
    // vojvoda doma vidí skupinu hned – ves se ptá (askedTick), hráč odpoví, že je u hry
    let state = inChunks(journey(), LAUNCH + 3, 1, [ATTACK], w).state;
    const v = state.alarm!.villages.find((x) => x.villageId === 'knezice')!;
    expect(v.askedTick).toBeDefined();
    delete v.askedTick;
    v.presenceTick = state.tick;
    const playing = inChunks(state, state.tick + 20, 1, [ATTACK], w);
    expect(defences(playing)).toEqual([]);
    expect(decisions(playing.state)).toBeUndefined();
    // hráč odešel – přítomnost je starší než 1 herní den
    state = playing.state;
    const left = state.alarm!.villages.find((x) => x.villageId === 'knezice')!;
    left.presenceTick = state.tick - absentTicks(clock) - 1;
    const step = stepJourney(state, state.tick + 1, [ATTACK], w);
    expect((step.adoptions ?? []).filter((a) => a.body.then?.kind === 'attack')).toHaveLength(1);
    expect(decisions(step.state)).toMatchObject([
      { bridgeId: 7, tick: state.tick + 1, defend: true },
    ]);
  });
});

describe('jednou za výpravu a most (Review Focus 2)', () => {
  it('další takty ani výprava po kouscích (1 / 7 / 40 taktů) nedají druhé předání', () => {
    const w = (): CampaignWorld => worldOf({ forest: 'east' });
    const whole = inChunks(journey(), LAUNCH + 400, 400, [ATTACK], w());
    expect(defences(whole)).toHaveLength(1);
    for (const every of [1, 7, 40]) {
      const parts = inChunks(journey(), LAUNCH + 400, every, [ATTACK], w());
      expect(parts.adoptions).toEqual(whole.adoptions);
      expect(parts.events).toEqual(whole.events);
      expect(parts.state.alarm).toEqual(whole.state.alarm);
    }
  });

  it('dva mosty vsi → dvě rozhodnutí; muže pošle jen k prvnímu (žádný muž na dvou místech)', () => {
    // sekáči: lidé 1–2 na mostě 7, lidé 3–4 na mostě 8; posily přijdou po obou mostech
    const w = worldOf({
      state: knezice({ north: true }),
      reinforcements: [{ cell: EAST }, { cell: CELL, pos: { x: 100, z: 400 } }],
    });
    const attack = (seq: number, bridgeId: number, people: number[]): JourneyIntent => ({
      tick: LAUNCH + 1,
      seq,
      byPlayer: 'p1',
      body: {
        kind: 'attack',
        people,
        target: target(bridgeId, bridgeId === 7 ? { x: -6, z: 0 } : { x: -6, z: 300 }),
      },
    });
    const run = inChunks(
      journey(VILLAGER, 4),
      END,
      60,
      [attack(1, 7, [1, 2]), attack(2, 8, [3, 4])],
      w,
    );
    const all = defences(run);
    expect(all).toHaveLength(1);
    const decided = run.state.alarm!.villages.find((v) => v.villageId === 'knezice')!.bridges!;
    expect(decided.map((b) => b.bridgeId)).toEqual([7, 8]);
    expect(decided.filter((b) => b.defend)).toHaveLength(1);
    const sent = all[0]!.body.people.map((p) => p.recruit.ref.personId);
    expect(sent).toEqual([1, 2, 3, 4, 5, 6]);
    expect(all[0]!.body.adoptId).toBe('bridge-defence:j1:knezice:7');
    // most 8 sám by správce bránil také (posily ze severovýchodu přijdou po něm)
    const alone = inChunks(journey(VILLAGER, 4), END, 60, [attack(2, 8, [3, 4])], w);
    expect(defences(alone).map((a) => a.body.adoptId)).toEqual(['bridge-defence:j1:knezice:8']);
  });
});

describe('sekáči a lidé vsi v boji nájezdu', () => {
  it('bridgeCutters – živí lidé skupin s Útokem na most, i ti, co k němu jdou', () => {
    const s = inChunks(journey(), LAUNCH + 3, 3, [ATTACK], worldOf({ forest: 'east' })).state;
    const host = journeyAlarmHost(s);
    expect(bridgeCutters(s, host, 'knezice', 7).map((m) => m.ref.personId)).toEqual([1, 2, 3]);
    expect(bridgeCutters(s, host, 'knezice', 8)).toEqual([]);
    s.members[1]!.status = 'fallen';
    expect(bridgeCutters(s, journeyAlarmHost(s), 'knezice', 7).map((m) => m.ref.personId)).toEqual([
      1, 3,
    ]);
  });

  it('raidDefenders – lidé vsi v boji nájezdu výpravy na tu ves', () => {
    const s = journey();
    const fighter = (id: string, side: 'attack' | 'defend', ref: number): unknown => ({
      id,
      side,
      ref,
    });
    s.raids = [
      {
        target: { villageId: 'knezice', cell: CELL, pos: { x: -100, z: 0 } },
        battle: {
          fighters: [
            fighter('a:0', 'attack', 0),
            fighter('d:4', 'defend', 4),
            fighter('d:2', 'defend', 2),
          ],
        },
      } as unknown as JourneyRaid,
      { target: { villageId: 'jina', cell: CELL, pos: { x: 0, z: 0 } } } as unknown as JourneyRaid,
    ];
    expect([...raidDefenders(s, 'knezice')].sort()).toEqual([2, 4]);
    expect([...raidDefenders(s, 'jina')]).toEqual([]);
  });
});
