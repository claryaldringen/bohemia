// Mosty – čísla pravidel (bridges.md – Pravidla; Martin 4. 12. 2026 „Zkusme to tak, kdyžtak to
// později zklalibrujeme“, ostatní čísla návrh Clauda). Kamenný most se staví jako kostel
// (`CHURCH`, `LIME`, `MORTAR`).

import { length2 } from '../../landscape';
import type { Discovery } from '../../world/rules-discoveries';
import type { Point } from '../placement/polygon';
import type { BridgeKind } from '../types/types-bridges';
import { ABANDONMENT, STRUCTURE_REPAIR } from './rules-buildings';
import { CHURCH, LIME, MORTAR } from './rules-masonry';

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
  /** Novinka, od jejíhož roku ves dřevěný most postaví (Martin 4. 12. 2026: „od roku 800“). */
  fromDiscovery: 'woodenBridge',
} as const satisfies { fromDiscovery: Discovery } & Record<string, unknown>;

export const STONE_BRIDGE = {
  /** bridges.md – Cena: m³ zdiva na metr délky (mostovka 4 m, klenby a pilíře). */
  masonryM3PerM: 10,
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
 * Člověkodny kamenného mostu na metr délky: zdění, opracování a základy jako u kostela
 * (`CHURCH.work`) a vápno s pískem do malty (`LIME`, `MORTAR`) na každý m³ zdiva, k tomu skruž klenby.
 */
export function stoneBridgeManDaysPerM(): number {
  const perM3 =
    CHURCH.work.wallsManDaysPerM3 +
    CHURCH.work.dressingManDaysPerM3 +
    CHURCH.work.foundationDigManDaysPerM3 +
    MORTAR.m3PerMasonryM3 * MORTAR.sandShare * MORTAR.sandDigManDaysPerM3 +
    MORTAR.limeTPerMasonryM3 * LIME.manDaysPerLimeT;
  return STONE_BRIDGE.masonryM3PerM * perM3 + STONE_BRIDGE.centeringManDaysPerM;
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
