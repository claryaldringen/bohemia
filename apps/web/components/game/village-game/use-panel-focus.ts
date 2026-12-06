'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import type { VillageTarget } from '@/lib/scene/village-picking';

/** Požadavek panelu: přesunout pohled na cíl; pořadové číslo – i opakovaný klik na tentýž cíl. */
export interface FocusRequest {
  target: VillageTarget;
  serial: number;
}

export interface PanelFocus {
  /** Poslední požadavek panelu (null – zatím žádný) – dostane ho scéna, která cíl ukazuje. */
  request: FocusRequest | null;
  /** Výběr tlačítkem v panelu: vybere cíl a pošle na něj pohled; null jen výběr zruší. */
  select: (target: VillageTarget | null) => void;
}

/**
 * Výběr tlačítkem v panelu (web-ui.md – Výběr z panelu; Martin 6. 12. 2026: „Když označím
 * někoho nebo něco tlačítkem v panelu … chci aby se pohled přesunul tak, abych měl ten objekt
 * uprostřed.“): jediné místo, kudy jde výběr z panelu výběru i z odznaku vojvody – vybere cíl
 * a scéna, která ho ukazuje, na něj přesune pohled (`useSceneFocus`). Klik do scény ne.
 */
export function usePanelFocus(setSelected: (target: VillageTarget | null) => void): PanelFocus {
  const [request, setRequest] = useState<FocusRequest | null>(null);
  const select = useCallback(
    (target: VillageTarget | null): void => {
      setSelected(target);
      if (target) setRequest((prev) => ({ target, serial: (prev?.serial ?? 0) + 1 }));
    },
    [setSelected],
  );
  return { request, select };
}

/**
 * Scéna přesune pohled na cíl z panelu (`LandscapeScene.focusTarget`). Jen požadavky, které
 * přišly, když už scéna byla – po přepnutí mapy nebo návratu domů nastaví pohled scéna sama
 * (cizí mapa na skupinu, za kterou jde – journey.md). `only: 'people'` – scéna cizí mapy, kde
 * id staveb patří cizí vsi: jen lidé výpravy.
 */
export function useSceneFocus(
  scene: LandscapeScene | null,
  request: FocusRequest | null,
  only?: 'people',
): void {
  const last = useRef<{ scene: LandscapeScene | null; serial: number }>({
    scene: null,
    serial: request?.serial ?? 0,
  });
  useEffect(() => {
    const serial = request?.serial ?? 0;
    const before = last.current;
    last.current = { scene, serial };
    if (!scene || !request || before.scene !== scene || before.serial === serial) return;
    const kind = request.target.kind;
    if (only === 'people' && kind !== 'person' && kind !== 'people') return;
    scene.focusTarget(request.target);
  }, [scene, request, only]);
}
