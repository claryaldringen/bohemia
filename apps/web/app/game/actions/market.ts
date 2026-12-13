'use server';

import {
  marketOverviewForPlayer,
  marketPeopleForPlayer,
  offerSlavesForPlayer,
  orderArmsForPlayer,
  sendFetchPartyForPlayer,
  sendMarketExpeditionForPlayer,
  turnTripHomeForPlayer,
  type VillageActionResult,
} from '@/lib/village';
import {
  parseArmsOrderInput,
  parseFetchPartyInput,
  parseMarketExpeditionInput,
  parseMarketPeopleInput,
  parseSlaveOfferInput,
  parseTurnTripHomeInput,
  villageIdOf,
} from '@/lib/village-input';
import { withVillageCache } from '@bohemia/server';
import type { FetchSent, MarketTripPeople, MarketVillage } from '@bohemia/game';
import { INVALID_INPUT, NOT_SIGNED_IN, playerId, villageAction } from './_shared';

/** Přehled vsí, kam smí výprava na trh (markets.md – Pravidla 8): `{ villageId }`. */
export async function getMarketOverview(input: {
  villageId: string;
}): Promise<MarketVillage[] | { error: string }> {
  const id = await playerId();
  if (id === null) return { error: NOT_SIGNED_IN };
  const villageId = villageIdOf(input);
  if (villageId === null) return { error: INVALID_INPUT };
  return marketOverviewForPlayer(id, villageId);
}

/**
 * Lidé na prodej pro náhled výpravy (markets.md – Rozhodnutí plánu 3, bod 10): `{ villageId,
 * families, men, women }` – kolik skupin odejde a volní dospělí bez nich (`marketTripPeople`).
 */
export async function getMarketPeople(
  input: unknown,
): Promise<MarketTripPeople | { error: string }> {
  const id = await playerId();
  if (id === null) return { error: NOT_SIGNED_IN };
  const villageId = villageIdOf(input);
  const people = parseMarketPeopleInput(input);
  if (villageId === null || people === null) return { error: INVALID_INPUT };
  return marketPeopleForPlayer(id, villageId, people);
}

/**
 * Výprava na trh (markets.md – Pravidla 2 a 3): `{ villageId, targetVillageId, give, wants,
 * stayDays }`. Povede se – pohled na ves; odmítnutí use-case jde jako chyba s důvodem.
 */
export async function sendMarketExpedition(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseMarketExpeditionInput, async (id, villageId, parsed) => {
    const result = await sendMarketExpeditionForPlayer(id, villageId, parsed);
    return 'refused' in result ? { error: result.refused } : result;
  });
}

/**
 * Výprava vsi se na rozkaz vrátí domů – tlačítko Domů v panelu karavany (trade.md – Jak je
 * postavené, Návrat výpravy): `{ villageId, expeditionId }`. Povede se – pohled na ves; odmítnutí
 * use-case jde jako chyba s důvodem.
 */
export async function turnTripHome(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseTurnTripHomeInput, async (id, villageId, parsed) => {
    const result = await turnTripHomeForPlayer(id, villageId, parsed);
    return 'refused' in result ? { error: result.refused } : result;
  });
}

/**
 * Objednávka zbroje u cizích kupců ve vsi (markets.md – Rozhodnutí plánu 4, bod 15): `{ villageId,
 * good, amount }` – kolik kusů má ves od kupců koupit, 0 = nic.
 */
export async function orderArms(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseArmsOrderInput, orderArmsForPlayer);
}

/**
 * Nabídka otroků na trhu vlastní vsi (markets.md – Rozhodnutí plánu 5, bod 8): `{ villageId, count }`
 * – kolik otroků má ves nabízet, 0 = nic.
 */
export async function offerSlaves(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseSlaveOfferInput, offerSlavesForPlayer);
}

/**
 * Výprava pro věci z vlastní vsi do vsi ve válce s rodem (plán Dobývání budov – Úloha 11):
 * `{ villageId, targetId, wants, raw? }`. Vrací výsledek use-casu (`FetchSent`); špatný vstup,
 * nepřihlášený hráč a odmítnutá akce (právo, zámek) jsou `bad` – panel ukáže důvod u kurzoru.
 */
export async function sendFetchPartyAction(input: unknown): Promise<FetchSent> {
  const id = await playerId();
  const villageId = villageIdOf(input);
  const parsed = parseFetchPartyInput(input);
  if (id === null || villageId === null || parsed === null) return 'bad';
  const result = await withVillageCache(() => sendFetchPartyForPlayer(id, villageId, parsed));
  return 'refused' in result ? result.refused : 'error' in result ? 'bad' : 'sent';
}
