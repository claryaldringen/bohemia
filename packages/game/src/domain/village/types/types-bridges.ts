// Mosty (bridges.md) – stav vsi. Rozcestník typů je `types/index.ts`.

import type { Point } from '../placement/polygon';

/** Druh mostu: dřevěný od novinky `woodenBridge`, kamenný od `stoneBridge` (bridges.md). */
export type BridgeKind = 'wood' | 'stone';

/** Jak most zanikl: povodeň, zapálil ho útočník, strhl ho obránce (bridges.md – Kdo smí most zničit). */
export type BridgeLoss = 'flood' | 'burned' | 'torn';

/**
 * Dostavěný most přes vodní tok (bridges.md): konce na prvním suchém bodu obou břehů. Zaniklý most
 * zůstává v seznamu s `goneDay` (kronika, ruiny, účet povodní); stojí jen ten bez `goneDay`.
 */
export interface Bridge {
  id: number;
  kind: BridgeKind;
  ends: [Point, Point];
  /** Den dokončení. */
  builtDay: number;
  /** Stav dřeva (chátrání jako ostatní dřevěné stavby – `repair.ts`); chybí = jako nový. */
  condition?: number;
  /** Nepoužívá se – most se neopouští, jen strhne; pole jen kvůli společnému `Target` (structure-use). */
  disusedDay?: number;
  /** Den zániku; chybí = stojí. */
  goneDay?: number;
  gone?: BridgeLoss;
}

/** Co se staví: druh a konce mostu (`Construction.bridge`). */
export interface BridgeSite {
  kind: BridgeKind;
  ends: [Point, Point];
}
