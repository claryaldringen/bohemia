import { dwellingGatePoint } from '../../village/paths/network-grid';
import { house } from '../../village/core/__tests__/building-fixtures';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import type { GridCell } from '../../village/people/world-grid';
import type { Dwelling, Person, VillageState } from '../../village/types';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { newJourney } from '../journey';
import { takeCaptives } from '../journey-captives';
import type { CaptiveHome, EnterTarget, JourneyState } from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { msOfTick } from '../ticks';
import { CELL as KNEZICE_CELL, emptyOut, enemyVillage } from './capture-fixtures';
import { LAUNCH, SUMMER, flat, world as clock } from './war-fixtures';

// Fixtury Nastěhovat se (plán Dobytí vsi, fáze 1 – Úloha 3): dvě vsi rodu 'h1' – `lhota` na mapě
// (0, 0) se zemnicemi 3 a 5 a dvorcem 1 a `brod` na (2, 0) se zemnicí 4 – a cizí `knezice` (rod 'h2')
// na (1, 0). Výprava rodu 'h1' stojí u dveří cílového obydlí a má `entering`.

export const LHOTA_CELL: GridCell = { x: 0, y: 0 };
export const BROD_CELL: GridCell = { x: 2, y: 0 };
/** Ves vazala `vrbno` (rod 'h3') – její muži jdou s výpravou pána jako svolaní (C3). */
export const VRBNO_CELL: GridCell = { x: 3, y: 0 };
/** Žena z Vrbna (osoba 50, zemnice 7). */
export const VASSAL_WOMAN = 50;
export const VRBNO_HOME = {
  villageId: 'vrbno',
  name: 'Vrbno',
  cell: VRBNO_CELL,
  pos: { x: 880, z: 0 },
};
const HOME = { villageId: 'lhota', name: 'Lhota', cell: LHOTA_CELL, pos: { x: 880, z: 0 } };

/** První žena z výpravy (osoba 10 Lhoty). */
export const WOMAN = 10;
/** Žena vojvody – bydlí ve dvorci (osoba 2). */
export const MANOR_WIFE = 2;

const at = (x: number): { x: number; z: number; rotation: number } => ({ x, z: 100, rotation: 0 });

function person(id: number, dwellingId: number, age: number, sex: 'male' | 'female'): Person {
  return kin({ id, age, sex, home: dwellingId }, SUMMER);
}

/** `lhota`: vojvoda 1 a jeho žena 2 ve dvorci 1; lidé výpravy v zemnici 3; `residents` – cizí obyvatelé obydlí. */
function lhotaVillage(residents: Record<number, number>): VillageState {
  const people: Person[] = [
    { ...person(1, 1, 30, 'male'), line: true },
    person(MANOR_WIFE, 1, 28, 'female'),
  ];
  for (let i = 0; i < 6; i++) people.push(person(WOMAN + i, 3, 30, 'female'));
  for (let i = 0; i < 2; i++) people.push(person(20 + i, 3, 10, 'male'));
  for (let i = 0; i < 6; i++) people.push(person(30 + i, 3, 30, 'male'));
  people.push({ ...person(40, 3, 30, 'male'), line: true });
  for (const [dwellingId, n] of Object.entries(residents)) {
    for (let i = 0; i < n; i++)
      people.push(person(100 * Number(dwellingId) + i, Number(dwellingId), 30, 'female'));
  }
  const dwellings: Dwelling[] = [
    house(1, 0, { type: 'dvorec', position: at(60) }),
    house(3, 0, { type: 'zemnice', position: at(140) }),
    house(5, 0, { type: 'zemnice', position: at(100) }),
  ];
  return village(people, dwellings, { manorId: 1, lastDay: SUMMER });
}

function brodVillage(): VillageState {
  return village([person(1, 4, 40, 'male')], [{ ...dwelling(4), position: at(100) }], {
    manorId: null,
    lastDay: SUMMER,
  });
}

function vrbnoVillage(): VillageState {
  return village(
    [person(1, 7, 40, 'male'), person(VASSAL_WOMAN, 7, 30, 'female')],
    [{ ...dwelling(7), position: at(100) }],
    { manorId: null, lastDay: SUMMER },
  );
}

export interface HouseWorld extends CampaignWorld {
  /** Tentýž svět, kde ves zapsala den `day` (`lastDay`). */
  advanced(day: number): HouseWorld;
}

/**
 * Svět s `lhota`, `brod`, `knezice` a vsí vazala `vrbno`; `residents` – kolik cizích obyvatel má
 * obydlí Lhoty, `peace` – bez války, `disused` – opuštěná obydlí Lhoty (`disusedDay`).
 */
export function houseWorld(
  opts: {
    residents?: Record<number, number>;
    peace?: true;
    lastDay?: number;
    disused?: readonly number[];
  } = {},
): HouseWorld {
  const lhota = lhotaVillage(opts.residents ?? {});
  for (const d of lhota.dwellings) if (opts.disused?.includes(d.id)) d.disusedDay = SUMMER - 30;
  const brod = brodVillage();
  const knezice = enemyVillage();
  const vrbno = vrbnoVillage();
  for (const v of [lhota, brod, vrbno]) if (opts.lastDay !== undefined) v.lastDay = opts.lastDay;
  const maps: Record<string, CampaignMap> = {
    lhota: { landscape: flat(), obstacles: null, villageIds: ['lhota'] },
    brod: { landscape: flat(), obstacles: null, villageIds: ['brod'] },
    knezice: { landscape: flat(), obstacles: null, villageIds: ['knezice'] },
    vrbno: { landscape: flat(), obstacles: null, villageIds: ['vrbno'] },
  };
  const cells: Record<string, GridCell> = {
    lhota: LHOTA_CELL,
    brod: BROD_CELL,
    knezice: KNEZICE_CELL,
    vrbno: VRBNO_CELL,
  };
  const states: Record<string, VillageState> = { lhota, brod, knezice, vrbno };
  const houses: Record<string, string> = { lhota: 'h1', brod: 'h1', knezice: 'h2', vrbno: 'h3' };
  const names: Record<string, string> = {
    lhota: 'Lhota',
    brod: 'Brod',
    knezice: 'Kněžice',
    vrbno: 'Vrbno',
  };
  const w: HouseWorld = {
    clock,
    landscapeOf: (c) =>
      maps[Object.keys(cells).find((k) => cells[k]!.x === c.x && cells[k]!.y === c.y) ?? ''] ?? {
        landscape: flat(),
        obstacles: null,
        villageIds: [],
      },
    villageAt: (id) => states[id] ?? null,
    villageGone: (id) => !(id in states),
    alarmOf: (id) =>
      id in houses
        ? {
            playerId: id === 'knezice' ? 'p2' : id === 'vrbno' ? 'p3' : 'p1',
            npc: false,
            houseId: houses[id]!,
          }
        : null,
    villageNameOf: (id) => names[id] ?? null,
    enemyHouses: new Set(opts.peace ? [] : ['h2']),
    partiesOn: () => [],
    grids: new MarchGridMemo(),
    advanced: (day) => houseWorld({ ...opts, lastDay: day }),
  };
  return w;
}

const KNEZICE_HOME: CaptiveHome = {
  villageId: 'knezice',
  playerId: 'p2',
  houseId: 'h2',
  home: { villageId: 'knezice', name: 'Kněžice', cell: KNEZICE_CELL, pos: { x: -600, z: 100 } },
};

export interface SettleMix {
  /** Neozbrojené ženy Lhoty (osoby 10…). */
  women?: number;
  /** Chlapci Lhoty (osoby 20…). */
  boys?: number;
  /** Ozbrojení muži Lhoty (osoby 30…). */
  armed?: number;
  /** Muž rodu (osoba 40). */
  line?: number;
  /** Žena vojvody (osoba 2). */
  manorWife?: number;
  /** Zajatci z Kněžic (osoby 101…). */
  captives?: number;
}

/** Dveře obydlí `dwellingId` vsi `villageId` ve světě `houseWorld`. */
export function doorOf(villageId: string, dwellingId: number): Pos {
  const v = houseWorld().villageAt(villageId, SUMMER)!;
  const d = v.dwellings.find((x) => x.id === dwellingId)!;
  const gate = dwellingGatePoint(flat(), { type: d.type, position: d.position });
  return { x: gate.x, z: gate.z };
}

/**
 * Výprava `j1` rodu 'h1' z vsi Lhoty: lidé `mix` stojí u dveří obydlí `target` (na mapě jeho vsi) a mají
 * `entering`; vlastní ves `from` – ve vsi `from`, jinak Lhoty. Vůdce (osoba 1) není s nimi.
 */
export function settleParty(
  mix: SettleMix,
  target: { villageId: string; dwellingId: number },
): JourneyState {
  const cell =
    target.villageId === 'brod'
      ? BROD_CELL
      : target.villageId === 'knezice'
        ? KNEZICE_CELL
        : LHOTA_CELL;
  const ids: { id: number; extra: { female?: true; line?: true; bornYears: number } }[] = [];
  const add = (
    from: number,
    n: number,
    extra: { female?: true; line?: true; bornYears: number },
  ): void => {
    for (let i = 0; i < n; i++) ids.push({ id: from + i, extra });
  };
  add(WOMAN, mix.women ?? 0, { female: true, bornYears: 30 });
  add(20, mix.boys ?? 0, { bornYears: 10 });
  add(30, mix.armed ?? 0, { bornYears: 30 });
  add(40, mix.line ?? 0, { line: true, bornYears: 30 });
  add(MANOR_WIFE, mix.manorWife ?? 0, { female: true, bornYears: 28 });
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: ids.map(({ id, extra }) => ({
        ref: { villageId: 'lhota', personId: id },
        lord: false,
        strength: 1,
        fight: 50,
        bornDay: SUMMER - extra.bornYears * 365.25,
        ...(extra.female ? { female: true as const } : {}),
        ...(extra.line ? { line: true as const } : {}),
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  const door = doorOf(target.villageId, target.dwellingId);
  const entering: EnterTarget = { kind: 'house', ...target };
  for (const g of s.groups) {
    g.cell = { ...cell };
    g.pos = { ...door };
    g.goal = null;
    g.arrived = true;
    g.entering = { ...entering };
  }
  if ((mix.captives ?? 0) > 0) {
    const taken = Array.from({ length: mix.captives! }, (_, i) => ({
      person: person(101 + i, 1, 30, 'female'),
      home: KNEZICE_HOME,
      cell: { ...cell },
      pos: { ...door },
    }));
    takeCaptives(s, taken, 'lhota', s.tick, emptyOut());
    for (const g of s.groups) {
      g.arrived = true;
      g.entering = { ...entering };
    }
  }
  return s;
}

/** Stav `s` s další ženou (osoba 11), která stojí u týchž dveří a chce vejít (druhý příchod). */
export function withSecondEnter(s: JourneyState, target: EnterTarget, personId = 11): JourneyState {
  const next = structuredClone(s);
  const base = next.members[0] ?? null;
  const door = next.groups[0]?.pos ?? doorOf('lhota', 5);
  const cell = next.groups[0]?.cell ?? LHOTA_CELL;
  const party = { id: next.nextId++, phase: 'out' as const, arrivedTick: next.tick };
  next.parties.push(party);
  const group = {
    id: next.nextId++,
    party: party.id,
    order: 'follow-leader' as const,
    cell: { ...cell },
    pos: { ...door },
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    crossings: [],
    entering: { ...target },
  };
  next.groups.push(group as never);
  next.members.push({
    ...(base ?? ({} as never)),
    ref: { villageId: 'lhota', personId },
    group: group.id,
    status: 'active',
    female: true,
    bornDay: SUMMER - 30 * 365.25,
  });
  return next;
}
