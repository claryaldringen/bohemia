// Trasy a síť chůze ve scéně jdou klientovi jen při změně (roads-v2 plán, Úloha 4a; plán cest ke
// stavbám, Úloha 12): klient v dotazu na ves pošle klíče, které má, server při shodě pošle jen klíč
// a klient drží poslední. Vyšlapanost se nedoručuje – pěšiny dne nejsou (building-paths.md –
// Pravidlo 2).

import {
  obstaclesOf,
  routesCacheKey,
  walkNetFieldKey,
  walkNetFieldOf,
  type Landscape,
  type VillageRoutes,
  type VillageState,
  type WalkNetField,
} from '@bohemia/game';
import type { SceneVillage } from './village-view-scene-types';

/** Klíče, které klient má – příloha dotazu na ves. */
export interface KnownSceneData {
  routesKey?: string;
  /** Otisk sítě chůze pro postavy (`SceneWalkNet.key`). */
  walkNetKey?: string;
}

/**
 * Síť chůze pro postavy v paměti procesu podle krajiny (jedna ves na krajinu): přepočítá se jen
 * s jiným otiskem mapy chůze nebo povodní (`walkNetFieldKey`), ne každý den – prohlížeč ji stejně
 * drží, dokud se otisk nezmění.
 */
const walkNets = new WeakMap<Landscape, { key: string; net: WalkNetField | null }>();

/**
 * Síť chůze vsi pro postavy ve scéně (building-paths.md – pravidlo 7; `walkNetFieldOf` z jádra –
 * táž mřížka chodců a mapa posledních kusů jako vzdálenosti práce). Bez obydlí nebo cesty null.
 */
export function sceneWalkNet(
  state: VillageState,
  landscape: Landscape,
  day: number,
): WalkNetField | null {
  const key = walkNetFieldKey(state, day);
  const known = walkNets.get(landscape);
  if (known?.key === key) return known.net;
  const net = walkNetFieldOf(state, day, landscape, obstaclesOf(landscape));
  walkNets.set(landscape, { key, net });
  return net;
}

/**
 * Klíč tras pro scénu: otisk mapy tras (`VillageRoutes.key`) se nemění, když se jen převáží cesty
 * za den (paths.md – Stálé trasy, pravidlo 5) – klíč scény proto nese i součet cest za den.
 */
export function sceneRoutesKey(routes: VillageRoutes): string {
  return `${routes.key}/${routesCacheKey(routes.list)}`;
}

/** Klíč tras pohledu (pro dotaz na ves). */
export function knownSceneData(scene: SceneVillage | undefined): KnownSceneData {
  return {
    ...(scene?.routes?.list ? { routesKey: scene.routes.key } : {}),
    ...(scene?.walkNet && scene.walkNet.field !== null ? { walkNetKey: scene.walkNet.key } : {}),
  };
}

/** Server: trasy a síť chůze, které klient už má (`known`), se neposílají (jen klíč). */
export function trimKnownSceneData(scene: SceneVillage, known: KnownSceneData): SceneVillage {
  const sameRoutes =
    scene.routes !== undefined &&
    known.routesKey !== undefined &&
    scene.routes.key === known.routesKey;
  const sameNet =
    scene.walkNet !== undefined &&
    known.walkNetKey !== undefined &&
    scene.walkNet.key === known.walkNetKey;
  if (!sameRoutes && !sameNet) return scene;
  return {
    ...scene,
    ...(sameRoutes && scene.routes ? { routes: { key: scene.routes.key, list: null } } : {}),
    ...(sameNet && scene.walkNet ? { walkNet: { key: scene.walkNet.key, field: null } } : {}),
  };
}

/** Klient: server trasy nebo síť chůze vynechal, ale předchozí pohled je nemá (zahozeno). */
export function lostSceneData(received: SceneVillage, kept: SceneVillage): boolean {
  return (
    (received.routes?.list === null && !kept.routes) ||
    (received.walkNet?.field === null && !kept.walkNet)
  );
}

/** Klient: doplní vynechané trasy a síť chůze z předchozího pohledu (téhož klíče). */
export function keepSceneData(
  next: SceneVillage,
  previous: SceneVillage | undefined,
): SceneVillage {
  const routes = next.routes;
  const net = next.walkNet;
  const routesOmitted = routes !== undefined && routes.list === null;
  const netOmitted = net !== undefined && net.field === null;
  if (!routesOmitted && !netOmitted) return next;
  const rest: SceneVillage = { ...next };
  if (routesOmitted) {
    delete rest.routes;
    const old = previous?.routes;
    if (old && old.list !== null && old.key === routes.key) rest.routes = old;
  }
  if (netOmitted) {
    delete rest.walkNet;
    const old = previous?.walkNet;
    if (old && old.field !== null && old.key === net.key) rest.walkNet = old;
  }
  return rest;
}
