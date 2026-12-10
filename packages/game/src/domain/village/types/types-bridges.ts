// Mosty (bridges.md) – stav vsi. Rozcestník typů je `types/index.ts`.

import type { Point } from '../placement/polygon';
import type { StructureWear } from './types-land';

/** Druh mostu: dřevěný od novinky `woodenBridge`, kamenný od `stoneBridge` (bridges.md). */
export type BridgeKind = 'wood' | 'stone';

/**
 * Jak most zanikl: povodeň, útočník přesekal pilíře (`cut` – bridges.md – Zničení ve válce; `burned`
 * – zapálil ho dřívější rozkaz tažení, jen starší stavy), strhl ho obránce (bridges.md – Kdo smí most
 * zničit), nebo se zřítil zchátralý dřevěný (bridges.md – Chátrání a oprava).
 */
export type BridgeLoss = 'flood' | 'cut' | 'burned' | 'torn' | 'decayed';

/**
 * Přes jaký tok most vede (`bridgeSpanAt` – druh toku v místě kliku): potok (i přítok), nebo řeka
 * (kostry i prémie). Most přes řeku nahradí brod výpravám mezi mapami (`riverBridge` v souhrnu vsi
 * – plán mostů, Úloha 18).
 */
export type BridgeWater = 'stream' | 'river';

/**
 * Dostavěný most přes vodní tok (bridges.md): konce na prvním suchém bodu obou břehů. Zaniklý most
 * zůstává v seznamu s `goneDay` (kronika, ruiny, účet povodní); stojí jen ten bez `goneDay`.
 */
export interface Bridge {
  id: number;
  kind: BridgeKind;
  ends: [Point, Point];
  /** Přes jaký tok vede; chybí = neznámo (most postavený před 5. 12. 2026) – jako přes potok. */
  over?: BridgeWater;
  /** Den dokončení. */
  builtDay: number;
  /**
   * Stav dřeva dřevěného mostu (bridges.md – Chátrání a oprava): `abandonedDay` je zde den, od
   * kterého dřevo hnije (dokončení, dokončená oprava); bez něj se právě opravuje. Chybí = od dne
   * dokončení; kamenný most nechátrá.
   */
  wear?: StructureWear;
  /** Nepoužívá se – most se neopouští, jen strhne; pole jen kvůli společnému `Target` (structure-use). */
  disusedDay?: number;
  /** Den zániku; chybí = stojí. */
  goneDay?: number;
  gone?: BridgeLoss;
  /**
   * Přeseknutý most už správce postavil znovu nebo na jeho místě stojí či se staví jiný
   * (`bridgeRebuildStep` – groups.md, řádek 38; jednou za most – zruší-li hráč stavbu, správce ji
   * neopakuje). Chybí = ještě ne.
   */
  rebuilt?: true;
}

/** Co se staví: druh a konce mostu (`Construction.bridge`). */
export interface BridgeSite {
  kind: BridgeKind;
  ends: [Point, Point];
  /** Přes jaký tok (`BridgeSpan.over`); chybí = neznámo. */
  over?: BridgeWater;
}
