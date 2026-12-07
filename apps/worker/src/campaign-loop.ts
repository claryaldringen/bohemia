import type { CampaignResult, ConversionResult, JourneyResult } from '@bohemia/game';
import type { Logger } from './log';

// Smyčka tažení (plán 2026-11-03 – rozhodnutí 12): vedle smyčky vsí, perioda `WORKER_CAMPAIGN_MS`
// (1 s). Každé kolo napřed převede běžící tažení na výpravy (`convertCampaigns` – plán
// 2026-12-06-groups, Úloha B10), dopočte aktivní tažení do teď (`stepCampaigns`) a po nich výjezdy vojvody
// (`stepJourneys` – plán 2026-11-13, Úloha 4) – chyba jednoho tažení či výjezdu ani celého kola
// smyčku nezastaví. Žádná herní logika – jen plánování.

export interface CampaignLoopDeps {
  /**
   * Převod běžících tažení na výpravy (`convertCampaigns` – plán 2026-12-06-groups, Úloha B10) –
   * v kole před tažením; bez něj (`WORKER_CONVERT_CAMPAIGNS=0`) se tažení počítají jako dřív.
   */
  convert?: (input: { nowMs: number }) => Promise<ConversionResult[]>;
  /** `stepCampaigns` s připojenými porty. */
  step: (input: { nowMs: number }) => Promise<CampaignResult[]>;
  /** `stepJourneys` s připojenými porty – v témže kole po tažení; bez něj kolo jen tažení. */
  journeys?: (input: { nowMs: number }) => Promise<JourneyResult[]>;
  now: () => number;
  /** Spánek, který signál ukončení přeruší. */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  log: Logger;
}

/** Stejné hlášení chyby kola se do logu opakuje nejvýš jednou za minutu. */
const REPEAT_WARN_MS = 60_000;

function errorText(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

/**
 * Hlášení s chybou; opakování se pozná podle zprávy chyby (stack se liší místem volání). Tažení
 * a výjezdy mají každé své – chyby obou kol by se jinak střídaly a hlásily v každém kole.
 */
function warnOnce(
  deps: Pick<CampaignLoopDeps, 'now' | 'log'>,
): (prefix: string, error: unknown) => void {
  let lastWarn = '';
  let lastWarnAt = -Infinity;
  return (prefix, error) => {
    const at = deps.now();
    const key = `${prefix}${error instanceof Error ? error.message : String(error)}`;
    if (key === lastWarn && at - lastWarnAt < REPEAT_WARN_MS) return;
    lastWarn = key;
    lastWarnAt = at;
    deps.log.warn(`${prefix}${errorText(error)}`);
  };
}

/** Smyčka tažení (a výjezdů) do signálu ukončení; vrací počet kol. */
export async function runCampaignLoop(
  deps: CampaignLoopDeps,
  options: { campaignMs: number },
  signal: AbortSignal,
): Promise<number> {
  let rounds = 0;
  const warnCampaign = warnOnce(deps);
  const warnJourney = warnOnce(deps);
  const warnConvert = warnOnce(deps);

  while (!signal.aborted) {
    const started = deps.now();
    if (deps.convert) {
      try {
        for (const r of await deps.convert({ nowMs: started })) {
          if (r.outcome === 'failed') {
            warnConvert(`chyba převodu tažení ${r.campaignId}: `, r.error);
          } else if (r.outcome === 'converted') {
            deps.log.info(`tažení ${r.campaignId} je výprava`);
          } else {
            deps.log.debug(`převod tažení ${r.campaignId}: ${r.outcome}`);
          }
        }
      } catch (error) {
        warnConvert('kolo převodu tažení selhalo: ', error);
      }
    }
    try {
      const results = await deps.step({ nowMs: started });
      for (const r of results) {
        if (r.outcome === 'failed') {
          warnCampaign(`chyba tažení ${r.campaignId}: `, r.error);
        } else if (r.outcome !== 'idle') {
          deps.log.debug(`tažení ${r.campaignId}: ${r.outcome}`);
        }
      }
    } catch (error) {
      warnCampaign('kolo tažení selhalo: ', error);
    }
    // výjezdy v okamžiku téhož kola – i když kolo tažení selhalo
    if (deps.journeys) {
      try {
        const results = await deps.journeys({ nowMs: started });
        for (const r of results) {
          if (r.outcome === 'failed') {
            warnJourney(`chyba výjezdu ${r.journeyId}: `, r.error);
          } else if (r.outcome !== 'idle') {
            deps.log.debug(`výjezd ${r.journeyId}: ${r.outcome}`);
          }
        }
      } catch (error) {
        warnJourney('kolo výjezdů selhalo: ', error);
      }
    }
    rounds++;
    if (signal.aborted) break;
    await deps.sleep(Math.max(0, options.campaignMs - (deps.now() - started)), signal);
  }
  return rounds;
}
