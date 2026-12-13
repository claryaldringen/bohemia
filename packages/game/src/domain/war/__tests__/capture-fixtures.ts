import { expect } from 'vitest';
import { realTimeOf } from '../../calendar';
import { dwellingGatePoint } from '../../village/paths/network-grid';
import type { NewVillageEvent } from '../../village/core/inbox';
import { applyInboxDay } from '../../village/core/inbox';
import { house, manorVillage, workshop } from '../../village/core/__tests__/building-fixtures';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell, type GridCell } from '../../village/people/world-grid';
import type { CaptureRef, Person, VillageState } from '../../village/types';
import type { CampaignNotice, CampaignWorld, FightCommand } from '../war-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type {
  BuildingTarget,
  ChurchTarget,
  FightTarget,
  JourneyState,
  PartyPresence,
  PartyTarget,
} from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { tickContext, type TickContext, type TickOut } from '../tick-context';
import { msOfTick, TICK_MS } from '../ticks';
import { CHURCH, MEADOW, NAVE, TARGET_MAP, river } from './church-fixtures';
import { flat, LAUNCH, SUMMER, world as clock } from './war-fixtures';

// Společné fixtury Dobývání budov (plán 2026-12-13-building-capture – Úloha 2): cizí ves 'knezice'
// (rod 'h-knezice') na mapě (1, 0) s dvorcem 1, obydlím 2, kovárnou 5 a kostelem 50, výprava Lhoty
// (rod 'h-lhota') u dveří dvorce a běh výpravy po kouscích.

export const CELL: GridCell = { x: 1, y: 0 };
const HOME = {
  villageId: 'lhota',
  name: 'Lhota',
  cell: { x: 0, y: 0 },
  pos: { x: 880, z: 0 },
};
const KNEZICE = { villageId: 'knezice', name: 'Kněžice', cell: CELL, pos: { x: -600, z: 100 } };

/** Dvorec 1 stojí na (−620, 120), obydlí 2 na (−660, 160), kovárna 5 na (−600, 200). */
const MANOR_POSITION = { x: -620, z: 120, rotation: 0 };
const MANOR_GATE = dwellingGatePoint(flat(), { type: 'dvorec', position: MANOR_POSITION });

/** Kousek před dveřmi dvorce – do `WAR.burn.reachM`. */
export const NEAR: Pos = { x: MANOR_GATE.x - 3, z: MANOR_GATE.z };
/** Asi 60 m od dveří dvorce – skupina k nim napřed dojde. */
export const FAR: Pos = { x: MANOR_GATE.x - 60, z: MANOR_GATE.z - 20 };
/** Východní břeh potoka (`worldOf` s `river`) – dveře dvorce jsou na mapě daleko, za vodou. */
export const ACROSS: Pos = { x: -440, z: MANOR_GATE.z };

/**
 * Cizí ves 'knezice': dvorec 1 (mince 12, meče 2), obydlí 2, kovárna 5 (hřivny 40, ruda 30), kostel
 * 50 (vosk 3 kg, víno 300 l), zásoby 2000 kg.
 */
export function enemyVillage(): VillageState {
  const v = manorVillage();
  v.dwellings = [
    house(1, 0, { type: 'dvorec', position: { ...MANOR_POSITION } }),
    house(2, 0, { position: { x: -660, z: 160, rotation: 0 } }),
    house(5, 0, {
      position: { x: -600, z: 200, rotation: 0 },
      workshop: workshop('smith', { oreKg: 30 }),
    }),
  ];
  v.people = [1, 2, 5].map((dwellingId, i): Person => ({
    id: i + 1,
    bornDay: SUMMER - 30 * 365,
    dwellingId,
    sex: 'male',
  }));
  v.manorId = 1;
  v.storesKg = 2000;
  v.lastDay = SUMMER;
  v.coins = 12;
  v.arms = { swords: 2, bows: 0, arrows: 0 };
  v.crafts = { charcoalKg: 0, potteryKg: 0, ironBarsKg: 40, bloomKg: 0, woodToolsKg: 0 };
  delete v.gold;
  v.wineL = 300;
  v.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 3 };
  v.churches = [
    structuredClone({ ...CHURCH, id: 50, position: { ...NAVE, rotation: 0 }, priestId: 1 }),
  ];
  return v;
}

/** Svět s ves 'knezice' `v`; `facts` – skupiny na její mapě, `peace` – bez války, `river` – potok. */
export function worldOf(
  v: VillageState,
  opts: { facts?: PartyPresence[]; peace?: true; river?: true } = {},
): CampaignWorld {
  const lhota = village(
    [1, 2, 3, 4].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
    undefined,
    { lastDay: SUMMER },
  );
  const map = opts.river
    ? { ...TARGET_MAP, landscape: { ...flat(), rivers: [river()] } }
    : TARGET_MAP;
  const enemies: ReadonlySet<string> = new Set(opts.peace ? [] : ['h-knezice']);
  return {
    clock,
    landscapeOf: (cell) => (sameCell(cell, CELL) ? map : MEADOW),
    villageAt: (id) => (id === 'lhota' ? lhota : id === 'knezice' ? v : null),
    villageGone: (id) => id !== 'lhota' && id !== 'knezice',
    alarmOf: (id) =>
      id === 'knezice'
        ? { playerId: 'p2', npc: false, houseId: 'h-knezice' }
        : id === 'lhota'
          ? { playerId: 'p1', npc: false, houseId: 'h-lhota' }
          : null,
    enemyHouses: enemies,
    partiesOn: (cell) => (sameCell(cell, CELL) ? (opts.facts ?? []) : []),
    grids: new MarchGridMemo(),
  };
}

/**
 * Výprava `j1` rodu 'h-lhota' (muži 1–`men` Lhoty, každý s jídlem `foodKg`, výchozí 5; `carts` vozů
 * s prázdným jídlem) stojí na mapě Kněžic v bodě `at`; `attack` – cíl Útoku, `npc` – skupinu vede
 * NPC velitel (muž 1).
 */
export function party(
  men: number,
  at: Pos,
  opts: { carts?: number; foodKg?: number; attack?: FightTarget; npc?: true } = {},
): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h-lhota',
      home: HOME,
      recruits: Array.from({ length: men }, (_, i) => ({
        ref: { villageId: 'lhota', personId: i + 1 },
        lord: i === 0,
        strength: 1,
        fight: 50,
        foodKg: opts.foodKg ?? 5,
        bornDay: SUMMER - 30 * 365,
      })),
      ...(opts.carts
        ? {
            carts: Array.from({ length: opts.carts }, (_, i) => ({
              cartId: i + 1,
              kind: 'four-wheel' as const,
              foodKg: 0,
            })),
          }
        : {}),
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
  const p = s.parties[0]!;
  if (opts.attack) p.attack = structuredClone(opts.attack);
  if (opts.npc) p.npcLead = { personId: 1 };
  return s;
}

/** Cíl Útoku na obydlí `dwellingId` Kněžic (dům, dílnu či dvorec). */
export function buildingTarget(
  dwellingId: number,
  extra: Partial<BuildingTarget> = {},
): BuildingTarget {
  const d = enemyVillage().dwellings.find((x) => x.id === dwellingId)!;
  return {
    kind: 'building',
    villageId: 'knezice',
    dwellingId,
    houseId: 'h-knezice',
    cell: CELL,
    pos: { x: d.position.x, z: d.position.z },
    name: 'Kněžice',
    raided: true,
    ...extra,
  };
}

/** Cíl Útoku na kostel 50 Kněžic. */
export function churchTarget(extra: Partial<ChurchTarget> = {}): ChurchTarget {
  return {
    kind: 'church',
    villageId: 'knezice',
    name: 'Kněžice',
    churchId: 50,
    houseId: 'h-knezice',
    cell: CELL,
    pos: { x: NAVE.x - 20, z: NAVE.z },
    roof: { ...NAVE },
    way: 'door',
    raided: true,
    ...extra,
  };
}

/** Fakta skupiny rodu `houseId` uvnitř budovy `building` Kněžic (`men` mužů, osoby 1–`men`). */
export function presenceIn(building: CaptureRef, houseId: string, men = 1): PartyPresence {
  return {
    journeyId: `j-${houseId}`,
    partyId: 0,
    playerId: houseId === 'h-lhota' ? 'p1' : 'p2',
    houseId,
    villageId: houseId === 'h-lhota' ? 'lhota' : 'knezice',
    fight: null,
    groups: [
      {
        cell: { ...CELL },
        pos: { ...NEAR },
        members: Array.from({ length: men }, (_, i) => i + 1),
      },
    ],
    home: KNEZICE,
    ...(building.kind === 'church'
      ? { church: { villageId: 'knezice', churchId: building.churchId } }
      : { house: { villageId: 'knezice', dwellingId: building.dwellingId } }),
  };
}

/** Cíl Útoku na skupinu z faktů `p`. */
export function targetOf(p: PartyPresence): PartyTarget {
  return {
    kind: 'party',
    journeyId: p.journeyId,
    partyId: p.partyId,
    playerId: p.playerId,
    houseId: p.houseId,
    villageId: p.villageId,
  };
}

/** Taktů za herní den (`TICK_MS` – délka dne ze světových hodin). */
export const DAY_TICKS: number = Math.round(
  (realTimeOf({ year: 501, month: 7, day: 16 }, clock) -
    realTimeOf({ year: 501, month: 7, day: 15 }, clock)) /
    TICK_MS,
);

export function emptyOut(): TickOut {
  return { events: [], notices: [] };
}

export function ctxOf(world: CampaignWorld): TickContext {
  return tickContext(world);
}

export interface CaptureRun {
  state: JourneyState;
  events: NewVillageEvent[];
  notices: CampaignNotice[];
  fightCommands: FightCommand[];
}

/** `ticks` taktů po krocích `chunk` taktů (nebo do konce výpravy) ze stavu `from`. */
export function run(
  world: CampaignWorld,
  from: JourneyState,
  ticks: number,
  chunk = 1,
): CaptureRun {
  let state = from;
  const events: NewVillageEvent[] = [];
  const notices: CampaignNotice[] = [];
  const fightCommands: FightCommand[] = [];
  const end = from.tick + ticks;
  while (state.tick < end && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(end, state.tick + chunk), [], world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    notices.push(...step.notices);
    fightCommands.push(...(step.journeyCommands ?? []));
    state = step.state;
  }
  return { state, events, notices, fightCommands };
}

/** Totéž po 1, 7 a 40 taktech přes JSON jako vcelku (stav, události, upozornění, záměry). */
export function chunksAgree(
  world: () => CampaignWorld,
  from: JourneyState,
  ticks: number,
): boolean {
  const whole = JSON.stringify(run(world(), structuredClone(from), ticks, ticks));
  return [1, 7, 40].every(
    (chunk) => JSON.stringify(run(world(), structuredClone(from), ticks, chunk)) === whole,
  );
}

/** Ves zapíše schránku `events` za den `day` (`applyInboxDay`). */
export function after(
  v: VillageState,
  events: readonly NewVillageEvent[],
  day: number,
): VillageState {
  const next = structuredClone(v);
  const today = events
    .filter((e) => e.villageId === 'knezice' && e.day === day)
    .map((e, seq) => ({ id: e.ref, villageId: e.villageId, day: e.day, seq, body: e.body }));
  applyInboxDay(next, day, today);
  next.lastDay = day;
  return next;
}
