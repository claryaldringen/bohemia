// Mosty – čísla pravidel (bridges.md – Pravidla; Martin 4. 12. 2026 „Zkusme to tak, kdyžtak to
// později zklalibrujeme“, ostatní čísla návrh Clauda). Kamenný most se staví jako kostel
// (`CHURCH`, `LIME`, `MORTAR`).

import { length2 } from '../../landscape';
import type { Discovery } from '../../world/rules-discoveries';
import type { Point } from '../placement/polygon';
import type { BridgeKind } from '../types/types-bridges';
import type { ChurchCost, ChurchWork } from '../types/types-masonry';
import { ABANDONMENT, STRUCTURE_REPAIR } from './rules-buildings';
import { CHURCH, LIME, MORTAR } from './rules-masonry';
import { STONE } from './rules-stone';

export const WOODEN_BRIDGE = {
  /** bridges.md – Cena: 1 kláda na metr délky. */
  logsPerM: 1,
  /** bridges.md – Cena: 8 člověkodní na metr délky (Martin 4. 12. 2026: „Zkusme to tak“). */
  manDaysPerM: 8,
  /** Rozhodnutí plánu 12: vozová cesta 3,5 m + zábradlí. */
  widthM: 4,
  /**
   * Životnost dřevěného mostu bez oprav, roky od plného stavu (bridges.md – Dál návrh Clauda:
   * chátrá jako ostatní dřevěné stavby; návrh Clauda – jako hať a lávka upravené cesty, roads.md).
   */
  lifeYears: ABANDONMENT.fallYears.bridge,
  /** Plná oprava ze stavu 0: podíl z práce a klád stavby (mostovka a zábradlí, piloty vydrží déle). */
  repairShare: STRUCTURE_REPAIR.share.bridge,
  /** Rozhodnutí plánu 16: rozebrání dřevěného mostu, čd na metr. */
  teardownManDaysPerM: 1,
  /**
   * bridges.md – Čísla – Zničení ve válce (Martin 8. 12. 2026: přesekají pilíře, kde je u břehu
   * mělko; číslo návrh Clauda): přeseknout pilíře u břehu je práce jako rozebrat jedno pole mostu
   * mezi řadami pilot – 5 m × `teardownManDaysPerM` (1 čd na metr) × 10 h = 50 člověkohodin
   * (5 mužů ≈ 10 h, 10 mužů ≈ 5 h), bez ohledu na délku mostu.
   */
  cutManHours: 50,
  /** Novinka, od jejíhož roku ves dřevěný most postaví (Martin 4. 12. 2026: „od roku 800“). */
  fromDiscovery: 'woodenBridge',
} as const satisfies { fromDiscovery: Discovery } & Record<string, unknown>;

export const STONE_BRIDGE = {
  /** bridges.md – Cena: m³ zdiva na metr délky (mostovka 4 m, klenby a pilíře). */
  masonryM3PerM: 10,
  /**
   * bridges.md – Cena (návrh Clauda): podíl zdiva v základech – pilíře v korytě a opěry v březích
   * (výkop a zdění jako základy kostela); zbytek jsou klenby, poprsní zdi a mostovka (zdi kostela).
   */
  foundationShare: 1 / 3,
  /** bridges.md – Cena: klády na skruž klenby, na metr délky. */
  centeringLogsPerM: 1,
  /** bridges.md – Cena (návrh Clauda): tesařská práce na skruži klenby, čd na metr délky. */
  centeringManDaysPerM: 4,
  /** Novinka kamenného mostu (Martin 4. 12. 2026: od roku 1130). */
  fromDiscovery: 'stoneBridge',
} as const satisfies { fromDiscovery: Discovery } & Record<string, unknown>;

/** Šance, že povodeň mapy strhne most (bridges.md – Povodeň; Martin 4. 12. 2026: „Ano“). */
export const BRIDGE_FLOOD = { wood: 1 / 6, stone: 1 / 100 } as const satisfies Record<
  BridgeKind,
  number
>;

/**
 * Rozhodnutí plánu 12 (návrh Clauda): natočení mostu klávesou nejvýš o tolik stupňů od kolmice
 * k toku – šikmý most je delší.
 */
export const BRIDGE_TURN_MAX_DEG = 15;

/** Novinka, kterou druh mostu vyžaduje. */
export const BRIDGE_DISCOVERY: Readonly<Record<BridgeKind, Discovery>> = {
  wood: WOODEN_BRIDGE.fromDiscovery,
  stone: STONE_BRIDGE.fromDiscovery,
};

/**
 * Metry mostu: vzdálenost konců nahoru na celé metry, nejméně 1 – jen přesná aritmetika (`length2`),
 * délku počítá i náhled u kurzoru v prohlížeči.
 */
export function bridgeLengthM(ends: readonly [Point, Point]): number {
  const [a, b] = ends;
  return Math.max(1, Math.ceil(length2(b[0] - a[0], b[1] - a[1]) - 1e-9));
}

/**
 * Cena kamenného mostu délky `lengthM` jako cena kostela (`churchCost` – bridges.md, Cena: „kamenný
 * most se staví jako kostel“): zdivo `masonryM3PerM` na metr, z toho `foundationShare` základy
 * (pilíře a opěry), zbytek zdi; vápno, písek a vápenec z malty (`MORTAR`, `LIME`), práce po druzích
 * (`ChurchWork`) – lámání kamene a vápence bez vzdálenosti lomu, pálení vápna i se stavbou pece,
 * bez střechy a výzdoby. Dřevo = skruž (`centeringLogsPerM` klád po `CHURCH.woodKgPerLog`)
 * a pálení vápna; tesařská práce na skruži je příprava staveniště (`stoneBridgeCenteringManDays`).
 */
export function stoneBridgeCost(lengthM: number): ChurchCost {
  const w = CHURCH.work;
  const masonryM3 = STONE_BRIDGE.masonryM3PerM * lengthM;
  const foundationM3 = masonryM3 * STONE_BRIDGE.foundationShare;
  const wallsM3 = masonryM3 - foundationM3;
  const limeT = masonryM3 * MORTAR.limeTPerMasonryM3;
  const limestoneT = limeT * LIME.limestonePerLimeT;
  const sandM3 = masonryM3 * MORTAR.m3PerMasonryM3 * MORTAR.sandShare;
  const woodKg =
    lengthM * STONE_BRIDGE.centeringLogsPerM * CHURCH.woodKgPerLog + limeT * LIME.woodKgPerLimeT;
  const work: Record<ChurchWork, number> = {
    foundation: foundationM3 * (w.foundationDigManDaysPerM3 + w.wallsManDaysPerM3),
    quarry: (masonryM3 + limestoneT / LIME.limestoneTPerM3) * STONE.quarryManDaysPerM3,
    lime: limeT * LIME.manDaysPerLimeT + LIME.kilnBuildManDays,
    sand: sandM3 * MORTAR.sandDigManDaysPerM3,
    walls: wallsM3 * (w.wallsManDaysPerM3 + w.dressingManDaysPerM3),
    roof: 0,
    decor: 0,
  };
  return { masonryM3, stoneM3: masonryM3, limeT, limestoneT, sandM3, woodKg, work };
}

/** Tesařská práce na skruži klenby kamenného mostu délky `lengthM` (čd; bridges.md – Cena). */
export function stoneBridgeCenteringManDays(lengthM: number): number {
  return STONE_BRIDGE.centeringManDaysPerM * lengthM;
}

/**
 * Člověkodny kamenného mostu na metr délky (`stoneBridgeCost` po druzích práce a skruž): zdění,
 * základy, lámání, vápno a písek jako u kostela – bez jednorázové stavby pece a bez nošení kamene
 * z lomu (podle vzdálenosti lomu).
 */
export function stoneBridgeManDaysPerM(): number {
  const work = Object.values(stoneBridgeCost(1).work).reduce((sum, x) => sum + x, 0);
  return work - LIME.kilnBuildManDays + stoneBridgeCenteringManDays(1);
}

/** Cena mostu délky `lengthM`: práce (čd) a dřevo (klády). */
export function bridgeCost(
  kind: BridgeKind,
  lengthM: number,
): { laborManDays: number; logs: number } {
  return kind === 'wood'
    ? {
        laborManDays: WOODEN_BRIDGE.manDaysPerM * lengthM,
        logs: WOODEN_BRIDGE.logsPerM * lengthM,
      }
    : {
        laborManDays: stoneBridgeManDaysPerM() * lengthM,
        logs: STONE_BRIDGE.centeringLogsPerM * lengthM,
      };
}
