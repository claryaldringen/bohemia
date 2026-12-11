import type { JourneyResult } from '@bohemia/game';
import type { Logger } from './log';

// Smyčka výprav (plán 2026-11-03 – rozhodnutí 12; dřív „smyčka tažení“, tažení zrušil plán
// 2026-12-06-groups, Úloha B12): vedle smyčky vsí, perioda `WORKER_CAMPAIGN_MS` (1 s). Každé kolo
// dopočte výpravy do teď (`stepJourneys`) – chyba jedné výpravy ani celého kola smyčku nezastaví.
// Žádná herní logika – jen plánování.

export interface JourneyLoopDeps {
  /** `stepJourneys` s připojenými porty. */
  journeys: (input: { nowMs: number }) => Promise<JourneyResult[]>;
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

/** Hlášení s chybou; opakování se pozná podle zprávy chyby (stack se liší místem volání). */
function warnOnce(
  deps: Pick<JourneyLoopDeps, 'now' | 'log'>,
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

/** Smyčka výprav do signálu ukončení; vrací počet kol. */
export async function runJourneyLoop(
  deps: JourneyLoopDeps,
  options: { campaignMs: number },
  signal: AbortSignal,
): Promise<number> {
  let rounds = 0;
  const warnJourney = warnOnce(deps);

  while (!signal.aborted) {
    const started = deps.now();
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
    rounds++;
    if (signal.aborted) break;
    await deps.sleep(Math.max(0, options.campaignMs - (deps.now() - started)), signal);
  }
  return rounds;
}
