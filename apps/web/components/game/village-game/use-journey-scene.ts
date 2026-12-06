'use client';

import { useEffect, useMemo } from 'react';
import type { GridCell } from '@bohemia/game';
import { useJourneyVisitors } from '@/hooks/use-journey-visitors';
import { useTravellers } from '@/hooks/use-travellers';
import { setE2EHook, type E2EHooks } from '@/lib/e2e-hooks';
import { sceneHuntOf, sceneJourneysOf, type ExpeditionView } from '@/lib/journey-view';
import { sceneCaravansOf } from '@/lib/travellers-view';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import type { SceneJourney } from '@/lib/scene/journey-riders';

/**
 * Hloučky výprav ve scéně vsi (journey.md – Scéna vsi): vlastní z pohledů `own` (poslední
 * stav bez interpolace – muže posouvá scéna), cizí skupiny z návštěvníků vsi. Předá je scéně
 * a vrátí je pro panel výběru (klik na cizí skupinu).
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
}): SceneJourney[] {
  const visitors = useJourneyVisitors(villageId, scene !== null);
  const journeys = useMemo(
    () => sceneJourneysOf({ own, visitors, cell, villageId }),
    [own, visitors, cell, villageId],
  );

  useEffect(() => {
    scene?.setJourneys(journeys);
  }, [scene, journeys]);

  // kdo jde mapou vsi (docs/code/scene-village.md – Karavany kupců ve scéně) – scéna zatím kreslí
  // jen karavany kupců, cesty mezi vsemi přidá plán 2026-12-05-travel-tempo (Úloha 10)
  const travellers = useTravellers(villageId, scene !== null && cell !== null);
  const caravans = useMemo(() => sceneCaravansOf(travellers), [travellers]);
  const cx = cell?.x;
  const cy = cell?.y;
  useEffect(() => {
    if (cx !== undefined && cy !== undefined)
      scene?.setMerchantCaravans(caravans, { x: cx, y: cy });
  }, [scene, caravans, cx, cy]);
  // karavany ze scény zmizí s odpojením hooku nebo výměnou scény
  useEffect(() => () => scene?.setMerchantCaravans([], { x: 0, y: 0 }), [scene]);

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
    return () => setE2EHook('journeyScene', undefined);
  }, [scene]);

  return journeys;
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
      })),
      banner: stats.banner,
      phase: stats.phase,
      led: stats.led,
      groom: stats.groom,
      gate: stats.gate,
      awayHorses: stats.awayHorses,
      selected: stats.selected,
    };
  };
}
