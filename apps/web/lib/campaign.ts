import 'server-only';
import type { JourneyCells } from '@bohemia/game';
import { createTrailExitSource } from '@bohemia/db';
import { createCampaignCells } from '@bohemia/server';
import { getDatabase } from './db';
import { gameDeps } from './game';

// Mapy políček pro tažení a výpravy (war.md, journey.md) – composition root sdílené mezipaměti
// krajin (`createCampaignCells`).

let cells: JourneyCells | null = null;

/**
 * Mapy políček pro tažení a výpravy (sdílená mezipaměť krajin, prázdná políčka v LRU) – jedny na
 * proces; i mapa vsi výpravy místní mřížky rodu (`villageMapOf` – lov odříznutého nováčka).
 */
export function campaignCells(): JourneyCells {
  if (cells) return cells;
  const deps = gameDeps();
  cells = createCampaignCells({
    settlements: deps.settlements,
    villages: deps.villages,
    landscapes: deps.landscapes,
    worldSeed: deps.worldSeed,
    // vstupy zemských stezek sousedních vsí ze souhrnů (trade.md – Pokračování na sousední mapě)
    trailExits: createTrailExitSource(getDatabase()),
  });
  return cells;
}
