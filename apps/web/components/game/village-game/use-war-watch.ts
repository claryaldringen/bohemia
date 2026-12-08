'use client';

import { useEffect, useMemo } from 'react';
import type { WorldClock } from '@bohemia/game';
import { useWarScene } from '@/hooks/use-war-scene';
import { fightSeatsOf } from '@/lib/journey-view';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import { warKeyOfSettlement } from '@/lib/server-events/protocol';
import { sceneWarOf } from '@/lib/war-scene-view';

export interface WarWatch {
  /**
   * Lidé vsi v boji nájezdu na ni (id osob, groups.md – bod 7): Jdi jim neodmítne důvod výjezdu ze
   * vsi (žena, dítě) – o tom, co v boji jde, rozhodne server.
   */
  raidFighters: ReadonlySet<number>;
}

/**
 * Válka ve scéně (war.md – Ve scéně – napojení na hru): boje, cizí skupiny a varování na mapě
 * sídla kreslí scéna (co je vidět, rozhodl server – mlha války). Útok na ves je rozkaz Útok skupiny
 * ve scéně (groups.md, bod 1); obránce vede své lidi v boji nájezdu sám (groups.md, bod 7).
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
  /** Zobrazená ves (její lidé v boji nájezdu). */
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
  return { raidFighters };
}
