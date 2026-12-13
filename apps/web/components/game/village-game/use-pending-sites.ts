'use client';

import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import {
  CRAFT_BASE,
  suggestVillageName,
  type BuildableDwellingType,
  type Craft,
  type DwellingPlot,
  type DwellingType,
  type Landscape,
  type Position,
  type SacredBuildingKind,
} from '@bohemia/game';
import {
  foundVillage,
  placeDwelling,
  placePier,
  placeBridge,
  placeQuarry,
  placeSacred,
  placeThreshingFloor,
  placeWorkshop,
  settleJourney,
  placeManor,
} from '@/app/game/actions';
import {
  placementVillageFromScene,
  scenePlot,
  type SceneVillage,
  type VillageView,
} from '@/lib/village-view';
import type { PlacementResult } from '@/lib/scene/village-types';
import { EMPTY_SCENE, withPending, type PendingSite } from './scene-village';
import type { ActionResult } from './village-data';

/** Potvrzený most z umisťování: druh, klik na vodě, natočení a konce, které ukázal duch. */
export type BridgeBuild = Extract<PlacementResult, { kind: 'bridge' }>;

export interface PendingSites {
  /** Ves pro scénu: stav ze serveru a staveniště, která čekají na odpověď serveru. */
  sceneVillage: SceneVillage;
  /** Ves pro kontrolu umístění v prohlížeči – i s obydlími, která ještě čekají na server. */
  placementScene: () => SceneVillage;
  placementVillage: () => ReturnType<typeof placementVillageFromScene>;
  /**
   * Zahájí stavbu obydlí ve vsi; polozemnice na pozemku (`plot`). Ves zakládá `buildManor`.
   */
  buildDwelling: (type: BuildableDwellingType, position: Position, plot?: DwellingPlot) => void;
  /**
   * Založí ves dvorcem (trade.md – Dvůr od prvního dne): zemnice na místě domu a dvůr vedle něj;
   * po příjezdu osadníků nová ves na cestě, jinak první ves hráče.
   */
  buildManor: (position: Position, plot: DwellingPlot) => void;
  buildWorkshop: (craft: Craft, position: Position, type?: DwellingType) => void;
  buildSacred: (type: SacredBuildingKind, position: Position) => void;
  buildThreshingFloor: (position: Position) => void;
  /** Zahájí stavbu mola (boats.md – Molo) – `position` nese natočení k vodě z kontroly. */
  buildPier: (position: Position) => void;
  /** Zahájí stavbu mostu (bridges.md) – staveniště hned ve scéně; server osu přepočítá. */
  buildBridge: (result: BridgeBuild) => void;
  buildQuarry: (position: Position) => void;
}

/**
 * Staveniště odeslaná na server (web-ui.md – Stavba): obydlí, dílna, modla, svatyně a humno se
 * ve scéně ukážou hned (záporné id) a zabírají místo v kontrole umístění, dokud server
 * neodpoví. Akce jdou přes frontu `runBuildAction` (Shift + klik staví víc obydlí po sobě).
 */
export function usePendingSites({
  view,
  viewRef,
  decoded,
  seed,
  founderNameRef,
  runBuildAction,
}: {
  view: VillageView | null;
  viewRef: RefObject<VillageView | null>;
  decoded: Landscape;
  /** Seed krajiny sídla – podle něj hra navrhne jméno vsi. */
  seed: number;
  founderNameRef: RefObject<string | null>;
  runBuildAction: (action: () => Promise<ActionResult>) => Promise<void>;
}): PendingSites {
  const [pending, setPending] = useState<PendingSite[]>([]);
  const pendingRef = useRef<PendingSite[]>([]);
  const pendingId = useRef(0);

  const sceneVillage = useMemo(
    () => withPending(view ? view.scene : EMPTY_SCENE, pending),
    [view, pending],
  );

  const placementScene = useCallback(
    () => withPending(viewRef.current?.scene ?? EMPTY_SCENE, pendingRef.current),
    [viewRef],
  );
  const placementVillage = useCallback(
    () => placementVillageFromScene(placementScene()),
    [placementScene],
  );

  const setPendingList = (list: PendingSite[]): void => {
    pendingRef.current = list;
    setPending(list);
  };

  const buildDwelling = (
    type: BuildableDwellingType,
    position: Position,
    plot?: DwellingPlot,
  ): void => {
    const villageId = viewRef.current?.id;
    if (!villageId) return;
    const entry: PendingSite = {
      kind: 'dwelling',
      id: -1 - pendingId.current++,
      type,
      position,
      ...(plot ? { plot: scenePlot(decoded, plot) } : {}),
    };
    setPendingList([...pendingRef.current, entry]);
    void runBuildAction(() =>
      placeDwelling({ villageId, type, position, ...(plot ? { plot } : {}) }),
    ).finally(() => setPendingList(pendingRef.current.filter((d) => d.id !== entry.id)));
  };

  const buildManor = (position: Position, plot: DwellingPlot): void => {
    const view = viewRef.current;
    // ve vsi bez dvorce (manor.md – Ves bez dvorce) je staveniště dvorec podle doby, při zakládání
    // vsi zemnice; v obou případech hned zabírá obě políčka pozemku v kontrole umístění
    const entry: PendingSite = {
      kind: 'dwelling',
      id: -1 - pendingId.current++,
      type: view && !view.journey ? (view.build.manor?.dwellingType ?? 'zemnice') : 'zemnice',
      position,
      plot: scenePlot(decoded, plot),
    };
    setPendingList([...pendingRef.current, entry]);
    const villageId = view?.id ?? null;
    const yard = plot.yard;
    void runBuildAction(() => {
      if (villageId === null) {
        return foundVillage({
          name: suggestVillageName(seed),
          dwelling: position,
          ...(yard ? { yard } : {}),
          ...(founderNameRef.current !== null ? { lordName: founderNameRef.current } : {}),
        });
      }
      // lidé na cestě po příjezdu umisťují první zemnici, ves bez dvorce staví nový dvorec
      return view?.journey
        ? settleJourney({ villageId, dwelling: position, ...(yard ? { yard } : {}) })
        : placeManor({ villageId, position, plot });
    }).finally(() => setPendingList(pendingRef.current.filter((d) => d.id !== entry.id)));
  };

  /** Zahájí stavbu řemeslné dílny (crafts.md) – staveniště hned ve scéně. */
  const buildWorkshop = (craft: Craft, position: Position, type?: DwellingType): void => {
    // nadzemní dílna (workshops.md) nese vybraný typ domu, dnešní dílna ne
    const house = type === 'vypleteny' || type === 'srub' ? type : undefined;
    const entry: PendingSite = {
      kind: 'dwelling',
      id: -1 - pendingId.current++,
      type: house ?? CRAFT_BASE[craft],
      position,
      craft,
    };
    setPendingList([...pendingRef.current, entry]);
    const villageId = viewRef.current?.id;
    if (!villageId) return;
    void runBuildAction(() =>
      placeWorkshop({ villageId, craft, position, ...(house ? { type: house } : {}) }),
    ).finally(() => setPendingList(pendingRef.current.filter((d) => d.id !== entry.id)));
  };

  /** Zahájí stavbu modly nebo svatyně (happiness.md) – staveniště hned ve scéně. */
  const buildSacred = (type: SacredBuildingKind, position: Position): void => {
    const entry: PendingSite = { kind: 'sacred', id: -1 - pendingId.current++, type, position };
    setPendingList([...pendingRef.current, entry]);
    const villageId = viewRef.current?.id;
    if (!villageId) return;
    void runBuildAction(() => placeSacred({ villageId, kind: type, position })).finally(() =>
      setPendingList(pendingRef.current.filter((d) => d.id !== entry.id)),
    );
  };

  /** Zahájí stavbu humna (production-chains.md – Humno) – v kontrole umístění hned zabírá místo. */
  const buildThreshingFloor = (position: Position): void => {
    const entry: PendingSite = { kind: 'threshing-floor', id: -1 - pendingId.current++, position };
    setPendingList([...pendingRef.current, entry]);
    const villageId = viewRef.current?.id;
    if (!villageId) return;
    void runBuildAction(() => placeThreshingFloor({ villageId, position })).finally(() =>
      setPendingList(pendingRef.current.filter((d) => d.id !== entry.id)),
    );
  };

  /** Zahájí stavbu mola (boats.md – Molo) – v kontrole umístění hned zabírá půdorys. */
  const buildPier = (position: Position): void => {
    const entry: PendingSite = { kind: 'pier', id: -1 - pendingId.current++, position };
    setPendingList([...pendingRef.current, entry]);
    const villageId = viewRef.current?.id;
    if (!villageId) return;
    void runBuildAction(() => placePier({ villageId, position })).finally(() =>
      setPendingList(pendingRef.current.filter((d) => d.id !== entry.id)),
    );
  };

  /** Zahájí stavbu mostu (bridges.md) – v kontrole umístění hned zabírá pás, server osu ověří. */
  const buildBridge = (result: BridgeBuild): void => {
    const entry: PendingSite = {
      kind: 'bridge',
      id: -1 - pendingId.current++,
      bridge: result.bridge,
      ends: result.ends,
    };
    setPendingList([...pendingRef.current, entry]);
    const villageId = viewRef.current?.id;
    if (!villageId) return;
    void runBuildAction(() =>
      placeBridge({
        villageId,
        bridge: result.bridge,
        x: result.x,
        z: result.z,
        turnDeg: result.turnDeg,
      }),
    ).finally(() => setPendingList(pendingRef.current.filter((d) => d.id !== entry.id)));
  };

  /** Zahájí stavbu lomu – plochy u skal (fortifications.md – Kámen); server místo ověří. */
  const buildQuarry = (position: Position): void => {
    const villageId = viewRef.current?.id;
    if (!villageId) return;
    void runBuildAction(() => placeQuarry({ villageId, position }));
  };

  return {
    sceneVillage,
    placementScene,
    placementVillage,
    buildDwelling,
    buildManor,
    buildWorkshop,
    buildSacred,
    buildThreshingFloor,
    buildPier,
    buildBridge,
    buildQuarry,
  };
}
