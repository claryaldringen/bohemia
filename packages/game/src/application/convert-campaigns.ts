import type { WorldClock } from '../domain/calendar';
import type { CampaignOutbox, JourneyState } from '../domain/war';
import { campaignToJourney, canConvertCampaign } from '../domain/war/campaign-to-journey';
import type { CampaignLock, CampaignRepository } from './campaigns';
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
  if (!point || point.outbox !== null || !canConvertCampaign(point.state)) return 'kept';
  const home = await deps.villages.find(point.state.assembly.villageId);
  const people = new Map((home?.state.people ?? []).map((p) => [p.id, p]));
  const conversion = campaignToJourney(point.state, deps.world, people);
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
