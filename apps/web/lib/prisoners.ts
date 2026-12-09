import { decidePrisoner, type NegotiateDeps, type PrisonerResult } from '@bohemia/game';
import { acceptanceDeps } from '@bohemia/server';
import { gameDeps, playerToday } from './game';

// Composition root zajatců (war.md – Vzdaní, zajetí a výkupné): rozhodnutí věznitele a hlásiče
// výkupného pro jednání. Herní logika je v `packages/game/src/application/prisoners.ts`.

/** Hlásiče výkupného pro `NegotiateDeps.ransom` – tytéž jako u přijetí (`acceptanceDeps`). */
export function ransom(): NonNullable<NegotiateDeps['ransom']> {
  return acceptanceDeps(gameDeps()).ransom;
}

/** Věznitel rozhodne o zajatci: držet, popravit, prodat pohana. */
export async function decidePrisonerForPlayer(
  playerId: string,
  input: { prisonerId: string; action: 'hold' | 'execute' | 'sell' },
): Promise<PrisonerResult> {
  const today = await playerToday(playerId);
  if (!today.ok) return { ok: false, reason: today.error };
  const deps = gameDeps();
  return decidePrisoner(
    {
      prisoners: deps.prisoners,
      villages: deps.villages,
      settlements: deps.settlements,
      // fakta map cesty propuštěného domů (travel.md – Pravidla 1)
      caravans: deps.caravans,
      locks: deps.locks,
      now: deps.now,
      // zajatec v domě z výpravy věznitele zmizí (`captive-out`)
      ...(deps.messengers ? { captiveOut: deps.messengers } : {}),
    },
    { playerId, ...input, today: today.day },
  );
}
