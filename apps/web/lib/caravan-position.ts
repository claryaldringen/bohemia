import type { DevWorldMap } from '@bohemia/game';

/** Karavana mapy světa s krokem pohybu (`DevWorldMap.caravans`). */
export type MapCaravan = DevWorldMap['caravans'][number];

/**
 * Poloha karavany v čase `nowMilliDay` (herní den × 1000 + tisíciny) ve středech map: lineární
 * pohyb od středu `from` v `departMilliDay` do středu `cell` v `arriveMilliDay`; před odjezdem
 * stojí v `from`, po příjezdu v `cell`. Bez `from` (čeká, právě vjela) stojí v `cell`; bez `cell`
 * null. Čistá funkce – web ji volá z animace mapy světa.
 */
export function caravanPosition(
  caravan: Pick<MapCaravan, 'cell' | 'from' | 'departMilliDay' | 'arriveMilliDay'>,
  nowMilliDay: number,
): { readonly x: number; readonly y: number } | null {
  const { cell, from } = caravan;
  if (cell === null) return null;
  if (from === null || nowMilliDay >= caravan.arriveMilliDay) return { x: cell.x, y: cell.y };
  const span = caravan.arriveMilliDay - caravan.departMilliDay;
  if (span <= 0 || nowMilliDay <= caravan.departMilliDay) return { x: from.x, y: from.y };
  const k = (nowMilliDay - caravan.departMilliDay) / span;
  return { x: from.x + (cell.x - from.x) * k, y: from.y + (cell.y - from.y) * k };
}
