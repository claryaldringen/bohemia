'use client';

import { useCallback, useEffect, useMemo } from 'react';
import type { WorldClock } from '@bohemia/game';
import { orderBreakout } from '@/app/game/actions';
import { useWarScene } from '@/hooks/use-war-scene';
import { fightSeatsOf } from '@/lib/journey-view';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import { warKeyOfSettlement } from '@/lib/server-events/protocol';
import { breakoutOf, sceneWarOf } from '@/lib/war-scene-view';
import { CONNECTION_FAILED } from './village-data';

export interface WarWatch {
  /** Rozkaz „Probít se“ – tlačítko jen u boje u vsi s opevněním s branou (rozhodl server). */
  breakout: ReturnType<typeof breakoutOf>;
  orderDefenderBreakout: () => Promise<string | null>;
  /**
   * Lidé vsi v boji nájezdu na ni (id osob, groups.md – bod 7): Jdi jim neodmítne důvod výjezdu ze
   * vsi (žena, dítě) – o tom, co v boji jde, rozhodne server.
   */
  raidFighters: ReadonlySet<number>;
}

/**
 * Válka ve scéně (war.md – Ve scéně – napojení na hru): boje, cizí skupiny a varování na mapě
 * sídla kreslí scéna (co je vidět, rozhodl server – mlha války) a rozkaz „Probít se“ obráncům za
 * hradbou. Útok na ves je rozkaz Útok skupiny ve scéně (groups.md, bod 1).
 */
export function useWarWatch({
  scene,
  settlementId,
  gameOver,
  world,
  villageId,
}: {
  scene: LandscapeScene | null;
  settlementId: string;
  gameOver: boolean;
  world: WorldClock;
  /** Zobrazená ves (rozkaz „Probít se“). */
  villageId: string | null;
}): WarWatch {
  // Válka na mapě sídla ve scéně (war.md – Ve scéně – napojení na hru): napadená ves i cizí
  // skupiny na mapě; co je vidět, rozhodl server (mlha války), scéna jen kreslí. Stav nese událost
  // `war` (server-events.md – Válka), jeden dotaz jde se scénou, při jiném sídle a po mezeře.
  // Po konci hry se válka nekreslí (přes vše je obrazovka porážky).
  const received = useWarScene(
    warKeyOfSettlement(settlementId),
    `/api/war-scene/${settlementId}`,
    scene !== null && !gameOver,
  );
  const warScene = gameOver ? null : (received ?? null);
  // boj nájezdu skupiny na ves: obránce vybírá své vesničany v boji a posílá je (groups.md, bod 7)
  const seats = useMemo(
    () => (warScene?.roster ? fightSeatsOf(warScene.roster, villageId) : undefined),
    [warScene, villageId],
  );
  useEffect(() => {
    scene?.setWar(sceneWarOf(warScene, world), seats);
  }, [scene, warScene, world, seats]);
  const raidFighters = useMemo(
    () =>
      new Set(
        Object.values(seats ?? {}).flatMap((s) =>
          s.own && s.raidVillageId !== undefined ? [s.personId] : [],
        ),
      ),
    [seats],
  );
  // Rozkaz „Probít se“ obráncům za hradbou (fortifications.md – Obrana bez násobku 3): tlačítko
  // jen u boje u vsi s opevněním s branou; jde-li, rozhodl server
  const breakout = breakoutOf(warScene);
  const orderDefenderBreakout = useCallback(async (): Promise<string | null> => {
    if (villageId === null) return CONNECTION_FAILED;
    try {
      const result = await orderBreakout({ villageId });
      return 'error' in result ? result.error : null;
    } catch {
      return CONNECTION_FAILED;
    }
  }, [villageId]);
  return { breakout, orderDefenderBreakout, raidFighters };
}
