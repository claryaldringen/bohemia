'use client';

import { useEffect, useMemo } from 'react';
import type { GridCell, TravellerOnCell } from '@bohemia/game';
import { useJourneyVisitors } from '@/hooks/use-journey-visitors';
import { useTravellers } from '@/hooks/use-travellers';
import { setE2EHook, type E2EHooks } from '@/lib/e2e-hooks';
import {
  caravanRaidsKey,
  sceneFightOf,
  sceneFightSeatsOf,
  sceneHuntOf,
  sceneJourneysOf,
  type ExpeditionView,
} from '@/lib/journey-view';
import { fightWarOf } from '@/lib/war-scene-view';
import { wrecksOf } from '@/lib/journey-wrecks';
import { forestBadgesOf } from '@/lib/scene/forest-garrison';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import type { SceneJourney } from '@/lib/scene/journey-riders';

/**
 * Hloučky výprav ve scéně vsi (journey.md – Scéna vsi): vlastní z pohledů `own` (poslední
 * stav bez interpolace – muže posouvá scéna), cizí skupiny z návštěvníků vsi. Předá je scéně
 * a vrátí je pro panel výběru (klik na cizí skupinu) – s nimi i kdo jde mapou vsi (panel karavany).
 */
export function useJourneyScene({
  scene,
  villageId,
  cell,
  own,
}: {
  scene: LandscapeScene | null;
  villageId: string | null;
  /** Políčko světa vsi ve scéně. */
  cell: GridCell | null;
  own: readonly ExpeditionView[];
}): { journeys: SceneJourney[]; travellers: readonly TravellerOnCell[] } {
  const visitors = useJourneyVisitors(villageId, scene !== null);
  const journeys = useMemo(
    () => sceneJourneysOf({ own, visitors, cell, villageId }),
    [own, visitors, cell, villageId],
  );

  useEffect(() => {
    scene?.setJourneys(journeys);
  }, [scene, journeys]);
  // lidé ukrytí v hustém lese – odznak s počtem u dveří (Úloha 11 plánu
  // 2026-12-08-captives-forest-herds)
  const badges = useMemo(() => forestBadgesOf(own, cell, villageId), [own, cell, villageId]);
  useEffect(() => {
    scene?.setForestBadges(badges);
  }, [scene, badges]);
  useEffect(() => () => scene?.setForestBadges([]), [scene]);
  // most padl, obydlí hoří – hned z výprav, ne až ves dostane událost (groups.md 31–35)
  useEffect(() => {
    scene?.setJourneyWrecks(villageId === null ? null : wrecksOf(visitors));
  }, [scene, visitors, villageId]);
  // boj skupin na mapě vsi (plán 2026-12-06-groups – Úloha A4) – tažení na mapě má přednost
  const fight = useMemo(() => sceneFightOf({ own, visitors, cell }), [own, visitors, cell]);
  // kdo je který bojovník – výběr a Útok ve scéně boje (Úloha B6)
  const seats = useMemo(
    () => sceneFightSeatsOf({ own, visitors, cell, villageId }),
    [own, visitors, cell, villageId],
  );
  useEffect(() => {
    scene?.setJourneyFight(fightWarOf(fight), seats);
  }, [scene, fight, seats]);
  useEffect(() => () => scene?.setJourneyFight(null), [scene]);

  // kdo jde mapou vsi – karavany kupců a cesty mezi vsemi (docs/code/scene-village.md – Karavany
  // kupců ve scéně, Cesty mezi vsemi ve scéně); výpravy a zásilky vsi kreslí karavana vsi; začátek
  // a konec přepadení karavany na mapě vsi je načte hned (Úloha B14)
  const raids = caravanRaidsKey(own, cell);
  const travellers = useTravellers(villageId, scene !== null && cell !== null, raids);
  const cx = cell?.x;
  const cy = cell?.y;
  useEffect(() => {
    if (cx !== undefined && cy !== undefined)
      scene?.setTravellers(travellers, { x: cx, y: cy }, villageId);
  }, [scene, travellers, cx, cy, villageId]);
  // cesty ze scény zmizí s odpojením hooku nebo výměnou scény
  useEffect(() => () => scene?.setTravellers([], { x: 0, y: 0 }, null), [scene]);

  // lov vsi scény (honci, vyhnané zvíře a psi) vedle výprav – scéna kreslí jen lov své vsi; nový
  // pohled každý takt lovu se jen předá – úklid `setHunt(null)` mezi takty by zahodil plynulý
  // pohyb zvířete a prach zásahu (`HuntRenderer.set`) a ves by se přestavěla (psi u dvorce)
  const hunt = useMemo(() => sceneHuntOf(own, villageId), [own, villageId]);
  useEffect(() => {
    scene?.setHunt(hunt);
  }, [scene, hunt]);
  // lov ze scény zmizí až s odpojením hooku nebo výměnou scény
  useEffect(() => () => scene?.setHunt(null), [scene]);

  useEffect(() => {
    if (!scene) return;
    setE2EHook('journeyScene', journeySceneHook(scene));
    setE2EHook('travellerSpots', () => scene.travellerSpots());
    setE2EHook('forestBadges', () => scene.forestBadgeStats());
    return () => {
      setE2EHook('journeyScene', undefined);
      setE2EHook('travellerSpots', undefined);
      setE2EHook('forestBadges', undefined);
    };
  }, [scene]);

  return { journeys, travellers };
}

/** Háček e2e `journeyScene` scény – vsi i cizí mapy (muži, praporek, odjezd). */
export function journeySceneHook(scene: LandscapeScene): NonNullable<E2EHooks['journeyScene']> {
  return () => {
    const stats = scene.journeyStats();
    return {
      riders: stats.riders.map((p) => ({
        journeyId: p.journeyId,
        own: p.own,
        key: p.key,
        personId: p.personId,
        x: p.x,
        z: p.z,
        mounted: p.mounted,
        look: p.look,
        led: p.led,
        speed: p.speed,
        ...(p.work ? { work: p.work } : {}),
        // zajatec s pouty a jeho ves (Úloha 6 plánu 2026-12-08-captives-forest-herds)
        ...(p.captive ? { captive: true as const, villageId: p.villageId ?? '' } : {}),
      })),
      banner: stats.banner,
      fighters: stats.fighters,
      phase: stats.phase,
      led: stats.led,
      groom: stats.groom,
      gate: stats.gate,
      awayHorses: stats.awayHorses,
      selected: stats.selected,
      carts: stats.carts,
    };
  };
}
