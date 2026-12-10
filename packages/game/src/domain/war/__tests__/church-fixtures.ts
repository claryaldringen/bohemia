import { expect } from 'vitest';
import { SURFACE_CODES, type Landscape, type StreamPoint } from '../../landscape';
import { churchDoor, defaultChurchDims } from '../../village/buildings/church-geometry';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell } from '../../village/people/world-grid';
import type { Church, Dwelling, Person, VillageState } from '../../village/types';
import type { CampaignAttack, CampaignMap, CampaignWorld, FightCommand } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type {
  ChurchTarget,
  JourneyIntent,
  JourneyState,
  PartyPresence,
  PartyTarget,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Společné fixtury Útoku na kostel (plán 2026-12-10-church-attack – Úlohy 4, 5, 7 a 8): Kněžice
// s kostelem 50 (kněz, vosk a víno) na mapě (1, 0), výprava Lhoty `j1` u dveří, běh výpravy
// po kouscích a fakta skupin Kněžic v kostele.

export const HOME = {
  villageId: 'lhota',
  name: 'Lhota',
  cell: { x: 0, y: 0 },
  pos: { x: 880, z: 0 },
};
export const CELL = { x: 1, y: 0 };
export const TARGET_MAP: CampaignMap = {
  landscape: flat(),
  obstacles: null,
  villageIds: ['knezice'],
};
export const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
/** Střed hlavní lodi kostela. */
export const NAVE = { x: -540, z: 60 };
export const CHURCH: Church = {
  id: 50,
  type: 'chancel',
  dims: defaultChurchDims('chancel'),
  position: { ...NAVE, rotation: 0 },
  finishedDay: SUMMER - 400,
  // kněz – muž 1 Kněžic
  priestId: 1,
};
export const DOOR_AT = churchDoor(CHURCH.type, CHURCH.dims, CHURCH.position);
export const DOOR = { x: DOOR_AT.x, z: DOOR_AT.z };
/** Kousek před dveřmi – do `WAR.burn.reachM`. */
export const NEAR = { x: DOOR.x - 3, z: DOOR.z };
/** Asi 60 m od dveří – skupina k nim napřed dojde. */
export const FAR = { x: DOOR.x - 60, z: DOOR.z - 20 };
export const HOUSE: Dwelling = {
  id: 7,
  type: 'polozemnice',
  builtDay: SUMMER - 400,
  condition: 1,
  position: { x: -620, z: 120, rotation: 0 },
};

/** Kněžice: muž (kněz) a žena v domě 7, kostel 50, vosk `waxKg` a víno `wineL`. */
export function knezice(waxKg = 3, wineL = 300): VillageState {
  const people: Person[] = [
    kin({ id: 1, age: 30, sex: 'male', home: 7 }, SUMMER),
    kin({ id: 2, age: 28, sex: 'female', home: 7 }, SUMMER),
  ];
  return village(people, [structuredClone(HOUSE)], {
    lastDay: SUMMER,
    storesKg: 200,
    grainPits: [],
    wineL,
    wares: { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg },
    churches: [structuredClone(CHURCH)],
  });
}

export function worldOf(target: VillageState, map: CampaignMap = TARGET_MAP): CampaignWorld {
  const lhota = village(
    [1, 2, 3, 4].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
    undefined,
    { lastDay: SUMMER },
  );
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? map : MEADOW),
    villageAt: (id) => (id === 'lhota' ? lhota : id === 'knezice' ? target : null),
    villageGone: (id) => id !== 'lhota' && id !== 'knezice',
    grids: new MarchGridMemo(),
  };
}

export const T: ChurchTarget = {
  kind: 'church',
  villageId: 'knezice',
  name: 'Kněžice',
  churchId: 50,
  houseId: 'h2',
  cell: CELL,
  pos: { ...DOOR },
  roof: { ...NAVE },
  way: 'door',
};
export const RAIDED: ChurchTarget = { ...T, raided: true };
/** Útok na střechu (Otázka 2) – lidé v kostele: rovnou zapálit. */
export const ROOF: ChurchTarget = { ...RAIDED, way: 'roof' };

export const KNEZICE = { villageId: 'knezice', name: 'Kněžice', cell: CELL, pos: { ...FAR } };
export const IN_CHURCH = { villageId: 'knezice', churchId: 50 };

/** Cíl Útoku na skupinu `partyId` výpravy `journeyId` hráče Kněžic. */
export const party = (journeyId: string, partyId = 0): PartyTarget => ({
  kind: 'party',
  journeyId,
  partyId,
  playerId: 'p2',
  houseId: 'h2',
  villageId: 'knezice',
});

/** Fakta skupiny `partyId` výpravy `journeyId` – lidé Kněžic `members` u dveří (v kostele, nebo venku). */
export function presence(
  journeyId: string,
  members: number[],
  inside = true,
  partyId = 0,
): PartyPresence {
  return {
    ...party(journeyId, partyId),
    fight: null,
    groups: [{ cell: { ...CELL }, pos: { ...DOOR }, members }],
    home: KNEZICE,
    ...(inside ? { church: { ...IN_CHURCH } } : {}),
  };
}

/** Svět Kněžic s fakty skupin `facts` na mapě kostela (pole se smí měnit mezi kroky). */
export function withFacts(
  v: VillageState,
  facts: PartyPresence[],
  map?: CampaignMap,
): CampaignWorld {
  return { ...worldOf(v, map), partiesOn: (cell) => (sameCell(cell, CELL) ? facts : []) };
}

/**
 * Výprava `j1` (muži 1–`men` Lhoty, každý s `foodKg` jídla; `line` – muži rodu, luk mají jen oni)
 * stojí na mapě Kněžic v bodě `at` s cílem `attack` (null – bez útoku).
 */
export function held(
  opts: { men?: number; at?: { x: number; z: number }; line?: number[]; foodKg?: number } = {},
  attack: ChurchTarget | null = RAIDED,
): JourneyState {
  const { men = 4, at = NEAR, line = [], foodKg = 5 } = opts;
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
        foodKg,
        bornDay: SUMMER - 30 * 365,
        ...(line.includes(i + 1) ? { line: true as const } : {}),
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
  if (attack) s.parties[0]!.attack = { ...attack };
  return s;
}

export interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  attacks: CampaignAttack[];
  /** Záměry jiným výpravám (`journeyCommands` – vykouření, boj skupin). */
  commands: FightCommand[];
  /** Takt, ve kterém přišla událost `church-fire` (−1 – nepřišla). */
  firedTick: number;
}

/** `n` taktů po krocích `chunk` taktů (nebo do konce výpravy) ze stavu `from`. */
export function run(
  world: CampaignWorld,
  from: JourneyState,
  n: number,
  chunk = 1,
  intents: readonly JourneyIntent[] = [],
): Run {
  let state = from;
  const events: NewVillageEvent[] = [];
  const attacks: CampaignAttack[] = [];
  const commands: FightCommand[] = [];
  let firedTick = -1;
  const end = from.tick + n;
  while (state.tick < end && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(end, state.tick + chunk), intents, world);
    expect(step.waiting).toBeNull();
    if (firedTick < 0 && step.villageEvents.some((e) => e.body.kind === 'church-fire')) {
      firedTick = step.state.tick;
    }
    events.push(...step.villageEvents);
    attacks.push(...(step.attacks ?? []));
    commands.push(...(step.journeyCommands ?? []));
    state = step.state;
  }
  return { state, events, attacks, commands, firedTick };
}

export const ofKind = (r: Pick<Run, 'events'>, kind: string): NewVillageEvent[] =>
  r.events.filter((e) => e.body.kind === kind);
export const bodiesOf = (r: Pick<Run, 'events'>, kind: string): unknown[] =>
  ofKind(r, kind).map((e) => e.body);
export const lootOf = (s: JourneyState): number =>
  s.members.reduce((kg, m) => kg + (m.lootKg ?? 0), 0);

/** Výprava na východním břehu ≈ 100 m od kostela – kostel je za vodou. */
export const EAST = { x: -440, z: 40 };

/** Řeka kostry od jihu k severu ve sloupci políček 30 (svět x ≈ −502,5 m), bez brodu. */
export function river(): StreamPoint[] {
  return Array.from({ length: 128 }, (_, k) => ({
    x: 30,
    y: 127 - k,
    halfWidthLeft: 1,
    halfWidthRight: 1,
    level: 5 - k / 127,
    shallow: false,
    bankLeft: 0,
    bankRight: 0,
  }));
}

/**
 * Rovina s hustým lesem na políčkách x < 16 (okraj lesa ≈ 180 m západně od dveří kostela) a x ≥ 110
 * (na východě – za řekou `river` dosažitelný jen z východního břehu).
 */
export function forested(): Landscape {
  const l = flat();
  for (let y = 0; y < l.size; y++) {
    for (let x = 0; x < l.size; x++) {
      if (x < 16 || x >= 110) l.surface[y * l.size + x] = SURFACE_CODES.forest;
    }
  }
  return l;
}

/** Mapa Kněžic s lesem (`forested`). */
export const FOREST_MAP: CampaignMap = {
  landscape: forested(),
  obstacles: null,
  villageIds: ['knezice'],
};
