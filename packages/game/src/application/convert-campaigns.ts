import type { WorldClock } from '../domain/calendar';
import type { CampaignOutbox, JourneyState } from '../domain/war';
import {
  campaignToJourney,
  campaignVillages,
  canConvertCampaign,
  type ConversionHome,
} from '../domain/war/campaign-to-journey';
import type { CampaignState } from '../domain/war/campaign-types';
import type { CampaignCells, CampaignLock, CampaignRepository } from './campaigns';
import { journeyHome } from './expedition';
import type { SettlementRepository } from './settlements';
import type { PassageRepository } from './passages';
import type { VillageRepository } from './villages';

// Převod běžících tažení na výpravy (groups.md – bod 1, Rozhodnutí plánu 17; plán 2026-12-06-groups –
// Úloha B10): worker každé kolo před dopočtem tažení převede, co jde (`campaignToJourney`) – výprava
// se stejným id vznikne a tažení skončí v jednom zápisu (`CampaignConversions`). Tažení v boji, nájezdu
// nebo s nedoručenou schránkou počká na další kolo.

/** Výsledek zápisu převodu. */
export type ConversionSave =
  /** Výprava vznikla, tažení skončilo. */
  | 'converted'
  /** Bod tažení se mezitím posunul, má schránku nebo tažení neběží – nic se nezměnilo. */
  | 'stale'
  /** Hráč má z domovské vsi běžící výpravu (jedna na ves) – tažení počká, než skončí. */
  | 'taken';

/** Port převodu – tažení skončí a výprava vznikne atomicky. */
export interface CampaignConversions {
  /**
   * Tažení `campaignId` s bodem v taktu `fromTick` bez nedoručené schránky skončí (`done`, bod
   * `phase: 'done'`, bez událostí) a vznikne výprava `journey` (týž id) s kontrolním bodem a schránkou
   * `outbox`; obojí, nebo nic.
   */
  convert(
    campaignId: string,
    input: {
      fromTick: number;
      journey: JourneyState;
      outbox: CampaignOutbox | null;
      createdAt: Date;
    },
  ): Promise<ConversionSave>;
}

export interface ConvertCampaignsDeps {
  campaigns: Pick<CampaignRepository, 'active' | 'checkpoint'>;
  campaignLock: CampaignLock;
  conversions: CampaignConversions;
  /** Lidé domovské vsi – jména a dovednosti lidí výpravy. */
  villages: Pick<VillageRepository, 'find'>;
  /** Ohlášení průchodu tažení přestanou platit jako po jeho konci. */
  passages?: Pick<PassageRepository, 'voidOfCampaign'>;
  /**
   * Místa dalších vsí mužů tažení z víc vsí (Úloha B9 – dvorec, `journeyHome`); chybí – takové
   * tažení doběhne jako tažení.
   */
  settlements?: Pick<SettlementRepository, 'find'>;
  cells?: Pick<CampaignCells, 'mapOf'>;
  world: WorldClock;
}

/** Jak dopadlo jedno tažení v kole převodu. */
export type ConversionOutcome =
  | ConversionSave
  /** Teď nejde (boj, nájezd, nedoručená schránka, muži z víc vsí) – zkusí se příští kolo. */
  | 'kept'
  /** Tažení počítá jiný proces. */
  | 'busy'
  | 'failed';

export interface ConversionResult {
  campaignId: string;
  outcome: ConversionOutcome;
  error?: unknown;
}

/** Jedno kolo převodu: všechna aktivní tažení; chyba jednoho ostatní nezastaví (`failed`). */
export async function convertCampaigns(
  deps: ConvertCampaignsDeps,
  input: { nowMs: number },
): Promise<ConversionResult[]> {
  const results: ConversionResult[] = [];
  for (const campaignId of await deps.campaigns.active()) {
    try {
      const held = await deps.campaignLock.tryRun(campaignId, () =>
        convertOne(deps, campaignId, input.nowMs),
      );
      results.push({ campaignId, outcome: held.ran ? held.value : 'busy' });
    } catch (error) {
      results.push({ campaignId, outcome: 'failed', error });
    }
  }
  return results;
}

async function convertOne(
  deps: ConvertCampaignsDeps,
  campaignId: string,
  nowMs: number,
): Promise<ConversionOutcome> {
  const point = await deps.campaigns.checkpoint(campaignId);
  if (!point || point.outbox !== null) return 'kept';
  const others = await otherHomes(deps, point.state);
  if (others === null || !canConvertCampaign(point.state, new Set(others.keys()))) return 'kept';
  const home = await deps.villages.find(point.state.assembly.villageId);
  const people = new Map((home?.state.people ?? []).map((p) => [p.id, p]));
  const conversion = campaignToJourney(point.state, deps.world, people, others);
  if (!conversion) return 'kept';
  const outbox: CampaignOutbox | null =
    conversion.villageEvents.length > 0
      ? { villageEvents: conversion.villageEvents, notices: [] }
      : null;
  const saved = await deps.conversions.convert(campaignId, {
    fromTick: point.state.tick,
    journey: conversion.journey,
    outbox,
    createdAt: new Date(nowMs),
  });
  if (saved === 'converted') await deps.passages?.voidOfCampaign(campaignId, new Date(nowMs));
  return saved;
}

/**
 * Další domovské vsi mužů tažení (Úloha B9): dvorec (`journeyHome` na políčku sídla) a lidé. Bez
 * repozitářů sídel a map, nebo ves bez sídla na mapě světa – null (tažení doběhne).
 */
async function otherHomes(
  deps: ConvertCampaignsDeps,
  state: CampaignState,
): Promise<Map<string, ConversionHome> | null> {
  const out = new Map<string, ConversionHome>();
  const ids = campaignVillages(state);
  if (ids.length === 0) return out;
  if (!deps.settlements || !deps.cells) return null;
  for (const id of ids) {
    const village = await deps.villages.find(id);
    const settlement = village ? await deps.settlements.find(village.settlementId) : null;
    const cell = settlement?.worldCell;
    if (!village || !cell) return null;
    const map = await deps.cells.mapOf(cell);
    out.set(id, {
      home: {
        villageId: id,
        name: village.name,
        cell: { ...cell },
        pos: journeyHome(village.state, cell, map.landscape),
      },
      people: new Map(village.state.people.map((p) => [p.id, p])),
    });
  }
  return out;
}
