import type { WorldClock } from '../domain/calendar';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import type { VillageState } from '../domain/village/types';
import {
  INTENT_LEAD_TICKS,
  inManorArea,
  manorArea,
  tickOfMs,
  upgradeJourney,
  type Pos,
  type JourneyCommand,
  type JourneyOrder,
  type RaidDefendOrder,
} from '../domain/war';
import { inFight } from '../domain/war/orders';
import type { CampaignCells } from './campaigns';
import type { JourneyRepository } from './journeys';
import { findPlayerVillage, type PlayerVillagesDeps } from './player-villages';

// Hráč napadené vsi řídí své vesničany v boji nájezdu skupiny (groups.md, bod 7 – Martin 7. 12. 2026:
// „Obránce by měl řídit svoje lidi v boji stejně jako útočník a stejně jako je tomu v klasických
// realtimových strategiích, třeba v 0AD.“): vybraní vesničané, kteří v boji nájezdu na jeho ves stojí
// (bojovník `d:<id>`), nejdou ze vsi jako rekruti – rozkaz dostanou záměrem `defend-raid` do výpravy
// útočníka (jako `defend` u boje skupin). Zda ves patří hráči záměru, ověří znovu krok výpravy.

export interface RaidDefenseDeps extends PlayerVillagesDeps {
  /** Mapa nájezdu – „Jdi sem“ do dvorce vsi je Domů (`manorArea`); bez ní Jdi vždy. */
  cells?: Pick<CampaignCells, 'mapOf'>;
  /** `activeAlarming` – bez něj nikdo v boji nájezdu (výběr jde dál jako dřív). */
  journeys: Pick<JourneyRepository, 'checkpoint' | 'addIntent'> &
    Partial<Pick<JourneyRepository, 'activeAlarming'>>;
  world: WorldClock;
}

/** Vstup příkazu (podmnožina `ExpeditionInput` – jen co obrana čte). */
export interface RaidDefenseInput {
  playerId: string;
  villageId: string;
  people: number[];
  command:
    | { kind: 'order'; order: JourneyOrder }
    | {
        kind: 'attack';
        target: { journeyId: string; partyId: number; personId?: number } | { villageId: string };
      }
    | { kind: string };
  now: Date;
}

/** Vesničané výběru v boji nájezdu výpravy `journeyId` (`people`) a zbytek výběru (`rest`). */
export interface RaidDefenders {
  journeyId: string;
  raidId: number;
  villageId: string;
  /** Stav vsi hráče – dvorec pro „Jdi sem“ = Domů. */
  village: VillageState;
  cell: GridCell;
  /** Takt kontrolního bodu výpravy – záměr nejdřív za ním. */
  since: number;
  people: number[];
  rest: number[];
}

export type RaidDefenseResult =
  { ok: true; journeyId: string } | { ok: false; reason: 'engaged' | 'nobody' };

/**
 * Vesničané výběru, kteří stojí v běžícím boji nájezdu na ves hráče (`d:<id>` na nohou): výpravy,
 * které ves varovaly (`activeAlarming` – napadená ves je ve varování vždy), první nájezd na ni
 * s někým z výběru. Cizí ves, nikdo v boji – null (výběr jde dál jako dřív). Nic nezapisuje.
 */
export async function raidDefenders(
  deps: RaidDefenseDeps,
  input: RaidDefenseInput,
): Promise<RaidDefenders | null> {
  const alarming = deps.journeys.activeAlarming?.bind(deps.journeys);
  if (!alarming || !Array.isArray(input.people) || input.people.length === 0) return null;
  // výpravy napřed (bez nájezdu na ves jeden dotaz), ves hráče až s nimi
  const journeyIds = await alarming(input.villageId);
  if (journeyIds.length === 0) return null;
  const own = await findPlayerVillage(deps, input);
  if (!own) return null;
  const villageId = own.village.id;
  for (const journeyId of journeyIds) {
    const point = await deps.journeys.checkpoint(journeyId);
    if (!point) continue;
    const s = upgradeJourney(point.state);
    for (const raid of s.raids ?? []) {
      const b = raid.battle;
      if (raid.target.villageId !== villageId || b?.outcome !== 'ongoing') continue;
      const standing = new Set(
        b.fighters.filter((f) => f.side === 'defend' && inFight(f)).map((f) => f.id),
      );
      const people = input.people.filter((id) => standing.has(`d:${id}`));
      if (people.length === 0) continue;
      const rest = input.people.filter((id) => !people.includes(id));
      return {
        journeyId,
        raidId: raid.id,
        villageId,
        village: own.village.state,
        cell: raid.target.cell,
        since: s.tick,
        people,
        rest,
      };
    }
  }
  return null;
}

/**
 * Rozkaz vesničanům v boji nájezdu (`raidDefenders`): Jdi na mapě nájezdu (bez políčka – mapa vsi;
 * do dvorce vsi – Domů, `inManor`), Domů a Útok na člověka výpravy útočníka jako záměr `defend-raid` za hráče na takt teď
 * + `INTENT_LEAD_TICKS`, nejdřív za bodem výpravy. Jiný příkaz (Jdi na jinou mapu, Přes okraj, Útok
 * bez člověka, Stráž…) – `engaged` („V boji.“ – vesničan ze své vsi z boje neodchází); výprava
 * mezitím skončila – `nobody`.
 */
export async function defendRaid(
  deps: RaidDefenseDeps,
  input: RaidDefenseInput,
  found: RaidDefenders,
): Promise<RaidDefenseResult> {
  const asked = raidOrderOf(input.command, found);
  if (asked === null) return { ok: false, reason: 'engaged' };
  const order = asked.kind === 'go' && (await inManor(deps, found, asked.pos)) ? HOME : asked;
  const tick = Math.max(tickOfMs(input.now.getTime(), deps.world), found.since) + INTENT_LEAD_TICKS;
  const body: JourneyCommand = {
    kind: 'defend-raid',
    raidId: found.raidId,
    villageId: found.villageId,
    people: found.people,
    order,
  };
  const added = await deps.journeys.addIntent(found.journeyId, {
    tick,
    byPlayer: input.playerId,
    body,
  });
  return added === null
    ? { ok: false, reason: 'nobody' }
    : { ok: true, journeyId: found.journeyId };
}

const HOME = { kind: 'home' } as const;

/**
 * „Jdi sem“ do dvorce vsi (dům, pozemek i dvůr – `manorArea`) je pro vesničany v boji Domů – jako pro
 * lidi výpravy (`homeByManor`; lord-control.md – Rozkazy, Martin 18. 11. 2026).
 */
async function inManor(deps: RaidDefenseDeps, found: RaidDefenders, pos: Pos): Promise<boolean> {
  if (!deps.cells) return false;
  const area = manorArea(found.village, (await deps.cells.mapOf(found.cell)).landscape);
  return area !== null && inManorArea(area, pos);
}

/** Rozkaz vesničanům v boji nájezdu z příkazu hráče; nejde – null. */
function raidOrderOf(
  command: RaidDefenseInput['command'],
  found: RaidDefenders,
): RaidDefendOrder | null {
  if (command.kind === 'order' && 'order' in command) {
    const order = command.order;
    if (order.kind === 'home') return { kind: 'home' };
    if (order.kind !== 'go' || (order.cell && !sameCell(order.cell, found.cell))) return null;
    return { kind: 'go', pos: { x: order.pos.x, z: order.pos.z } };
  }
  if (command.kind === 'attack' && 'target' in command) {
    const t = command.target;
    if ('villageId' in t || t.journeyId !== found.journeyId || t.personId === undefined)
      return null;
    return { kind: 'attack', personId: t.personId };
  }
  return null;
}
