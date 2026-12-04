import type { SettlementRepository } from './settlements';
import type { VillageRepository, VillageResult } from './villages';

/** Důvod odmítnutí mýta, které není celé číslo ≥ 0. */
export const INVALID_TOLL = 'Mýto musí být celé číslo mincí, nejméně nula.';

/**
 * Hráč určí mýto za průjezd karavany mapou (markets.md – Mýto a cesty karavan; Martin 2. 12. 2026:
 * „Ať si ho určí hráč“). Mýto drží sídlo vsi, ne ves – platí pro celou mapu i při správci. Právo
 * (jen držitel) ověřuje vstupní bod přes `ACTION_RIGHTS`. Mýto je celé číslo ≥ 0, horní mez není.
 */
export async function setToll(
  deps: { villages: VillageRepository; settlements: SettlementRepository },
  input: { villageId: string; coins: number },
): Promise<VillageResult> {
  if (!Number.isSafeInteger(input.coins) || input.coins < 0) {
    return { ok: false, reason: INVALID_TOLL };
  }
  const record = await deps.villages.find(input.villageId);
  if (record === null) return { ok: false, reason: 'Ves neexistuje.' };
  const done = await deps.settlements.setToll(record.settlementId, input.coins);
  if (!done) return { ok: false, reason: 'Sídlo neexistuje.' };
  return { ok: true, village: record };
}
