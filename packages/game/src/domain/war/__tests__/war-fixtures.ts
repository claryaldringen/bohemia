import { dayIndexOf, OFFICIAL_WORLD, realTimeOf } from '../../calendar';
import { SURFACE_CODES, type Landscape } from '../../landscape';
import type { PersonRef } from '../../village/types';
import type { GridCell } from '../../village/people/world-grid';
import type {
  CampaignGroup,
  CampaignMap,
  CampaignMember,
  CampaignTarget,
  CampaignVillage,
  CampaignWorld,
} from '../war-types';
import { MarchGridMemo } from '../march-grid';
import type { RaidHost } from '../raid-host';
import { dayOfTick } from '../ticks';

// Společné přípravky testů války a výprav: rovné mapy, tři muži ve dvou skupinách, cíl na sousední
// mapě.

const SIZE = 128;
export const world = OFFICIAL_WORLD;
export const SUMMER_DATE = { year: 501, month: 7, day: 15 };
export const SUMMER = dayIndexOf(SUMMER_DATE);
/** Takt vyslání – první celý takt letního dne. */
export const LAUNCH = Math.ceil((realTimeOf(SUMMER_DATE, world) - world.startMs) / 250);

/** Rovná louka bez překážek (jako v march.test.ts). */
export function flat(): Landscape {
  const surface = new Uint8Array(SIZE * SIZE).fill(SURFACE_CODES.meadow);
  return {
    size: SIZE,
    cellSizeM: 15,
    heights: new Float32Array(SIZE * SIZE),
    surface,
    fertility: new Uint8Array(SIZE * SIZE),
    villageSite: { x: 64, y: 64 },
    stream: [],
    obstacleLayer: null,
  };
}

export const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };

/** Svět z rovných map; `known` = políčka, která už jsou načtená (ostatní null). */
export function worldOf(known: (c: GridCell) => boolean = () => true): CampaignWorld {
  return {
    clock: world,
    landscapeOf: (cell) => (known(cell) ? MEADOW : null),
    villageAt: () => null,
    // mřížky napříč voláními jako worker – kroky po kouscích by jemnou mřížku stavěly znovu
    grids: new MarchGridMemo(),
  };
}

/** Výsledek kroků po kouscích – stav na konci a události a upozornění všech kousků. */
export function member(personId: number, group: number, mounted: boolean): CampaignMember {
  return {
    ref: { villageId: personId < 10 ? 'lhota' : 'brod', personId },
    playerId: 'p1',
    line: mounted,
    mounted,
    forced: false,
    strength: mounted ? 2 : 0.4,
    health: 100,
    vigor: 1,
    wounded: false,
    group,
    status: 'active',
  };
}

/**
 * Hostitel nájezdu ve shromaždišti – tvar, jaký dřív dávalo nové tažení (fáze `assembling`, skupiny
 * podle `member.group` stojí ve shromaždišti). Tažení je zrušené (war.md – Tažení po taktech);
 * testy nájezdu, varování a boje nad `RaidHost` z něj vycházejí.
 */
export interface HostInput {
  id: string;
  seed: number;
  tick: number;
  playerId: string;
  leaderName: string;
  commander: PersonRef;
  deputy: PersonRef | null;
  assembly: CampaignVillage;
  target: CampaignTarget;
  members: CampaignMember[];
  foodKg: number;
  liveCommand: boolean;
  ambush?: boolean;
}

export function raidHost(overrides: Partial<HostInput> = {}): RaidHost {
  const input: HostInput = {
    id: 'c1',
    seed: 42,
    tick: LAUNCH,
    playerId: 'p1',
    leaderName: 'Bořivoj',
    commander: { villageId: 'lhota', personId: 1 },
    deputy: null,
    assembly: { villageId: 'lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } },
    target: { villageId: 'knezice', cell: { x: 1, y: 0 }, pos: { x: -880, z: 30 } },
    members: [member(1, 0, true), member(2, 1, false), member(11, 1, false)],
    foodKg: 20,
    liveCommand: true,
    ...overrides,
  };
  const groupIds = [...new Set(input.members.map((m) => m.group))].sort((a, b) => a - b);
  const groups: CampaignGroup[] = groupIds.map((id) => ({
    id,
    order: 'follow-leader',
    cell: { ...input.assembly.cell },
    pos: { ...input.assembly.pos },
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    crossings: [],
  }));
  return {
    id: input.id,
    seed: input.seed,
    tick: input.tick,
    day: dayOfTick(input.tick, world),
    phase: 'assembling',
    playerId: input.playerId,
    leaderName: input.leaderName,
    commander: { ...input.commander },
    deputy: input.deputy ? { ...input.deputy } : null,
    assembly: structuredClone(input.assembly),
    target: structuredClone(input.target),
    members: structuredClone(input.members),
    groups,
    supplies: { foodKg: input.foodKg },
    loot: { foodKg: 0, herd: 0 },
    captives: [],
    liveCommand: input.liveCommand,
    ...(input.ambush ? { ambush: true as const } : {}),
    discovered: [],
    returnReason: null,
  };
}
