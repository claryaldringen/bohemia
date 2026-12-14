import type { NewVillageEvent, VillageEventBody } from '../village/core/inbox';
import { villageGate } from '../village/people/departure';
import type { GridCell } from '../village/people/world-grid';
import type { VillageState } from '../village/types';
import type { BattleFort } from './battle';
import type {
  CampaignAttack,
  CampaignJourneyCommand,
  FightCommand,
  CampaignNotice,
  CampaignWorld,
  UnitAdoption,
} from './war-types';
import { hasClosedGate, withGatesOpen, withGatesShut } from './gate-overlay';
import { mapFordsClosed, marchGrid, type MarchGrid, type Pos } from './march-grid';
import type { Lookout } from './lookouts';
import type { KnowledgeOut } from './seen';
import { continuationsOf } from './trail-continuation';
import type { RaidHost } from './raid-host';
import { mapHostId } from './map-host';

// Společné součástky taktu výpravy (`journey.ts`) a varování (`alarm.ts`): kontext taktu, mřížky
// pochodu, data, která chybí, a události do vsí. Vznikly pro tažení (plán 2026-11-09), po jeho
// zrušení (war.md – Tažení po taktech) zůstaly jen pro výpravy. Chování beze změny.

/** Data, bez kterých takt nejde spočítat – takt se zahodí a volající je načte. */
export class MissingData {
  constructor(
    readonly cells: GridCell[],
    readonly villageIds: string[],
  ) {}
}

/**
 * `each` pro všechny `items`; co chybí (`MissingData`), sebere a ohlásí na konci jedním
 * `MissingData` – jeden průchod výpočtu tak načte data všech, ne jen prvního (kolo smyčky tažení
 * má průchodů omezeně – závěrečná recenze D1). Výsledek se nemění: takt, kterému něco chybí, se
 * celý zahodí.
 */
export function gatherMissing<T>(items: Iterable<T>, each: (item: T) => void): void {
  const cells: GridCell[] = [];
  const villageIds = new Set<string>();
  for (const item of items) {
    try {
      each(item);
    } catch (error) {
      if (!(error instanceof MissingData)) throw error;
      cells.push(...error.cells);
      for (const id of error.villageIds) villageIds.add(id);
    }
  }
  if (cells.length > 0 || villageIds.size > 0) throw new MissingData(cells, [...villageIds]);
}

/** Výstup jednoho taktu – do výsledku se přidá, jen když takt doběhne. */
export interface TickOut {
  events: NewVillageEvent[];
  notices: CampaignNotice[];
  /** Znalost mapy pro rod (`JourneyStep.knowledge`, dřív i krok tažení). */
  knowledge?: KnowledgeOut[];
  /** Záměry výpravám a útoky z boje s hlídkou (dřív i tažení – Úloha 12). */
  journeyCommands?: CampaignJourneyCommand[];
  /** Záměry napadeným výpravám z boje skupin (`JourneyStep.journeyCommands` – groups Úloha A2). */
  fightCommands?: FightCommand[];
  attacks?: CampaignAttack[];
  /** Předání jednotek výpravám jiných hráčů (`JourneyStep.adoptions` – `adoptUnits`). */
  adoptions?: UnitAdoption[];
}

/** Mřížky pochodu jednoho volání (políčko a den; napříč voláními `world.grids`). */
export interface TickContext {
  world: CampaignWorld;
  grids: Map<string, MarchGrid>;
  /** Opevnění vsi pro bojiště (ves a den). */
  forts: Map<string, BattleFort[]>;
  /** Dříví vsi na otepi (`fuelOf`) podle klíče vsi a dne jako `forts`. */
  fuel: Map<string, Pos[]>;
  /** Oči vsi (`villageLookouts`) podle klíče vsi a dne (`ves@den`). */
  lookouts: Map<string, Lookout[]>;
  /** Takty doběhu od oka do středu vsi (`runTicks`) podle klíče `ves@den:oko`. */
  runs: Map<string, number>;
  /**
   * Zavřel správce ve výpravě kroku brány vsi a ves to ještě nemusí vědět (`stewardGatesShut`;
   * plán 2026-12-12-gate-control – Rozhodnutí plánu 4)? Mřížka i bojiště pak berou ves s branami
   * zavřenými (`withGatesShut`). Chybí – ne (pohled, jiné volání než krok výpravy).
   */
  gatesShut?: (villageId: string, day: number) => boolean;
}

/** Prázdný kontext jednoho volání kroku (`stepJourney`). */
export function tickContext(world: CampaignWorld): TickContext {
  return {
    world,
    grids: new Map(),
    forts: new Map(),
    fuel: new Map(),
    lookouts: new Map(),
    runs: new Map(),
  };
}

export const cellKey = (c: GridCell): string => `${c.x},${c.y}`;
export const sameCell = (a: GridCell, b: GridCell): boolean => a.x === b.x && a.y === b.y;

/** Událost do schránky vsi – `ref` je jedinečný: takt a pořadí v něm. */
export function villageEvent(
  s: RaidHost,
  out: TickOut,
  villageId: string,
  day: number,
  body: VillageEventBody,
): void {
  out.events.push({ villageId, day, ref: `camp:${s.id}:${s.tick}:${out.events.length}`, body });
}

/**
 * Upozornění taktu s klíčem `<základ>:n<pořadí>` – stejný takt spočtený znovu dá stejné klíče, dvě
 * upozornění téhož taktu různé (stejný základ jako `ref` událostí).
 */
export function stampNotices(notices: CampaignNotice[], base: string): CampaignNotice[] {
  return notices.map((n, i) => ({ ...n, ref: `${base}:n${i}` }));
}

/**
 * Odkud ves `state` na mapě `cell` vychází na cestu – útěk, posel a jejich volby (`refugeOptions`):
 * branka dvorce (`villageGate`) jako tažení a výprava (plán 2026-11-16-dense-forest – oprava Úlohy 5).
 * Mapa chybí – `MissingData`.
 */
export function villageStart(state: VillageState, cell: GridCell, ctx: TickContext): Pos {
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  return villageGate(state, map.landscape);
}

/**
 * Kdo projde zavřenou branou vlastní vsi (fortifications.md – Kdo zavírá bránu; plán
 * 2026-12-12-gate-control – Rozhodnutí plánu 5, návrh Clauda: brána se zavírá proti nepříteli, ne
 * proti vlastním): lidé rodu `houseId` (rod vsi z `alarmOf`) a vsí `villageIds` (domov lidí – platí
 * i bez portu rodů). Cizí skupiny (i spojenci) zavřenou branou neprojdou.
 */
export interface OwnGates {
  houseId: string | null;
  villageIds: readonly string[];
}

/**
 * Mřížka pochodu mapy políčka v den `day` – krajina, překážky, první ves na mapě, osy pokračování
 * zemských stezek sousedních vsí dostavěných před tím dnem (`continuationsOf`) a povodeň mapy
 * (`mapFordsClosed` – brody zavřené, most převede). Zavřená brána je stěna (`FortGate.closed`);
 * `own` – lidé rodu vsi jdou s branami vlastní vsi otevřenými (`withGatesOpen`; rod vsi se ptá jen,
 * má-li ves zavřenou bránu).
 */
export function gridOf(cell: GridCell, day: number, ctx: TickContext, own?: OwnGates): MarchGrid {
  const base = mapGrid(cell, day, ctx, false);
  if (own === undefined) return base;
  // mapu i ves načetl už `mapGrid` (jinak `MissingData`)
  const villageId = mapHostId(ctx.world.landscapeOf(cell)!);
  if (villageId === undefined) return base;
  const village = ctx.world.villageAt(villageId, day)!;
  // zavřená brána ve stavu vsi, nebo zavřená správcem ve výpravě (překryv)
  const closed = hasClosedGate(village) || ctx.gatesShut?.(villageId, day) === true;
  if (!closed || !ownsVillage(own, villageId, ctx)) return base;
  return mapGrid(cell, day, ctx, true);
}

/** Patří ves `villageId` lidem `own`? Rod vsi svět ještě nenačetl – `MissingData`. */
function ownsVillage(own: OwnGates, villageId: string, ctx: TickContext): boolean {
  if (own.villageIds.includes(villageId)) return true;
  if (own.houseId === null || ctx.world.alarmOf === undefined) return false;
  const owner = ctx.world.alarmOf(villageId);
  if (owner === null) throw new MissingData([], [villageId]);
  return owner.houseId === own.houseId;
}

/**
 * Mřížka mapy (`gridOf`); `open` – brány vsi na mapě otevřené (`withGatesOpen`), jinak zavřené
 * správcem výpravy, platí-li překryv (`ctx.gatesShut` → `withGatesShut`).
 */
function mapGrid(cell: GridCell, day: number, ctx: TickContext, open: boolean): MarchGrid {
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  const villageId = mapHostId(map);
  const shut = !open && villageId !== undefined && ctx.gatesShut?.(villageId, day) === true;
  const key = `${cellKey(cell)}@${day}${open ? ':open' : shut ? ':shut' : ''}`;
  const cached = ctx.grids.get(key);
  if (cached) return cached;
  let village = null;
  if (villageId !== undefined) {
    village = ctx.world.villageAt(villageId, day);
    if (village === null) throw new MissingData([], [villageId]);
    if (open) village = withGatesOpen(village);
    else if (shut) village = withGatesShut(village);
  }
  const continuations = continuationsOf(map, village, day);
  const fordsClosed = mapFordsClosed(map, village, day);
  const grid = ctx.world.grids
    ? ctx.world.grids.gridOf(map.landscape, map.obstacles, village, day, continuations, fordsClosed)
    : marchGrid(map.landscape, map.obstacles, village, {
        day,
        trailContinuations: continuations,
        ...(fordsClosed ? { fordsClosed } : {}),
      });
  ctx.grids.set(key, grid);
  return grid;
}
