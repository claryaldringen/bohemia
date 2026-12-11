'use server';

import { withVillageCache } from '@bohemia/server';
import type { GroupTradeView } from '@bohemia/game';
import { commandExpeditionForPlayer, groupTradeQuoteForPlayer } from '@/lib/journey';
import { parseExpeditionInput, parseTradeQuoteInput } from '@/lib/expedition-input';
import { tradeRefusalText } from '@/lib/group-trade-text';
import { expeditionReason } from '@/lib/journey-view';
import { INVALID_INPUT, NOT_SIGNED_IN, playerId } from './_shared';

// Server action výprav (expeditions.md; plán 2026-11-14 – Úloha 7). Tvar vstupu ověřuje
// `expedition-input.ts`, význam (bod na mapě, soused, dosažitelnost, válka) use-casy. Žádná herní
// logika tady.

/**
 * Příkaz vybraným lidem vsi (expeditions.md – Výběr a skupina) `{ villageId, people, carts?,
 * command }`: Jdi sem, Přes okraj, Domů, Osedlat, Sesednout; vybrané vozy vsi (`carts` – vozy
 * s jídlem, groups.md – Rozhodnutí plánu 16) jedou s lidmi ze vsi při rozkazu. Napřed rozkaz lidem, kteří už jsou ve výpravě
 * (bez zámku vsi – jen záměr), jsou-li ve výběru lidé ze vsi, přidá je `musterExpedition` pod
 * zámkem hráče (právo `war`). `{ ok }`, nebo důvod odmítnutí česky.
 */
export async function commandExpedition(input: unknown): Promise<{ ok: true } | { error: string }> {
  const id = await playerId();
  if (id === null) return { error: NOT_SIGNED_IN };
  const parsed = parseExpeditionInput(input);
  if (parsed === null) return { error: INVALID_INPUT };
  const result = await withVillageCache(() => commandExpeditionForPlayer(id, parsed));
  if ('error' in result) return result;
  if (result.ok) return { ok: true };
  // chráněný rod – text ochrany z use-casu (dny do konce ochrany)
  return {
    error: result.text ?? expeditionReason(result.reason, false, parsed.command.kind === 'strike'),
  };
}

/**
 * Náhled Obchodu skupiny ve vsi `{ villageId, people, hostId }` (groups.md – Obchod skupiny ve vsi;
 * plán 2026-12-11-group-trade – Úloha 7): ceny dne, nabídka vsi, co skupina nese, mince rodu a volné
 * místo – jen čtení, počítá `groupTradeQuote`. Pohled, nebo důvod odmítnutí česky.
 */
export async function groupTradeQuoteAction(
  input: unknown,
): Promise<GroupTradeView | { error: string }> {
  const id = await playerId();
  if (id === null) return { error: NOT_SIGNED_IN };
  const parsed = parseTradeQuoteInput(input);
  if (parsed === null) return { error: INVALID_INPUT };
  const result = await withVillageCache(() => groupTradeQuoteForPlayer(id, parsed));
  return 'refused' in result ? { error: tradeRefusalText(result.refused) } : result;
}
