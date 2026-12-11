import type { JourneyResult } from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import { runJourneyLoop, type JourneyLoopDeps } from '../journey-loop';

// Smyčka výprav: kolo po periodě, chyba výpravy ani kola smyčku nezastaví, signál ji ukončí.

function harness(steps: (() => Promise<JourneyResult[]>)[]): {
  deps: JourneyLoopDeps;
  stop: AbortController;
  warnings: string[];
  sleeps: number[];
  calls: number[];
} {
  let clock = 1_000;
  const stop = new AbortController();
  const warnings: string[] = [];
  const sleeps: number[] = [];
  const calls: number[] = [];
  const deps: JourneyLoopDeps = {
    journeys: ({ nowMs }) => {
      calls.push(nowMs);
      const next = steps[calls.length - 1];
      clock += 300; // výpočet kola trvá 300 ms
      if (calls.length >= steps.length) stop.abort();
      return next ? next() : Promise.resolve([]);
    },
    now: () => clock,
    sleep: (ms) => {
      sleeps.push(ms);
      clock += ms;
      return Promise.resolve();
    },
    log: { info: () => undefined, warn: (m) => warnings.push(m), debug: () => undefined },
  };
  return { deps, stop, warnings, sleeps, calls };
}

describe('runJourneyLoop', () => {
  it('chyba jedné výpravy i celého kola smyčku nezastaví; perioda 1 s od začátku kola', async () => {
    const { deps, stop, warnings, sleeps, calls } = harness([
      () =>
        Promise.resolve([
          { journeyId: 'a', outcome: 'failed', error: new Error('rozbitá výprava') },
          { journeyId: 'b', outcome: 'saved' },
        ]),
      () => Promise.reject(new Error('relation "journey" does not exist')),
      () => Promise.reject(new Error('relation "journey" does not exist')),
      () => Promise.resolve([{ journeyId: 'b', outcome: 'computed' }]),
    ]);
    const rounds = await runJourneyLoop(deps, { campaignMs: 1000 }, stop.signal);
    expect(rounds).toBe(4);
    expect(calls).toEqual([1_000, 2_000, 3_000, 4_000]);
    expect(sleeps).toEqual([700, 700, 700]);
    // stejná chyba kola se v minutě hlásí jen jednou
    expect(warnings.map((w) => w.split('\n')[0])).toEqual([
      'chyba výjezdu a: Error: rozbitá výprava',
      'kolo výjezdů selhalo: Error: relation "journey" does not exist',
    ]);
  });

  it('signál ukončení před kolem – žádné kolo', async () => {
    const { deps, stop, calls } = harness([]);
    stop.abort();
    expect(await runJourneyLoop(deps, { campaignMs: 1000 }, stop.signal)).toBe(0);
    expect(calls).toEqual([]);
  });
});
