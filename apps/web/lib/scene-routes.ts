// Trasy ve scéně jdou klientovi jen při změně (roads-v2 plán, Úloha 4a): klient v dotazu na ves
// pošle klíč tras, které má, server při shodě pošle `null` a klient drží poslední. Vyšlapanost se
// nedoručuje – pěšiny dne nejsou (building-paths.md – Pravidlo 2).

import { routePaths, routesCacheKey, type PathLine, type VillageRoutes } from '@bohemia/game';
import type { SceneVillage } from './village-view-scene-types';

/** Klíče, které klient má – příloha dotazu na ves. */
export interface KnownSceneData {
  routesKey?: string;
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
  return scene?.routes?.list ? { routesKey: scene.routes.key } : {};
}

/** Server: trasy, které klient už má (`known`), se neposílají (`null`). */
export function trimKnownSceneData(scene: SceneVillage, known: KnownSceneData): SceneVillage {
  const sameRoutes =
    scene.routes !== undefined &&
    known.routesKey !== undefined &&
    scene.routes.key === known.routesKey;
  if (!sameRoutes || !scene.routes) return scene;
  return { ...scene, routes: { key: scene.routes.key, list: null } };
}

/** Klient: server trasy vynechal, ale předchozí pohled je nemá (zahozeno). */
export function lostSceneData(received: SceneVillage, kept: SceneVillage): boolean {
  return received.routes?.list === null && !kept.routes;
}

/** Klient: doplní vynechané trasy z předchozího pohledu (téhož klíče). */
export function keepSceneData(
  next: SceneVillage,
  previous: SceneVillage | undefined,
): SceneVillage {
  const routes = next.routes;
  if (!routes || routes.list !== null) return next;
  const old = previous?.routes;
  const kept = old && old.list !== null && old.key === routes.key ? old : undefined;
  const rest: SceneVillage = { ...next };
  delete rest.routes;
  return kept ? { ...rest, routes: kept } : rest;
}

/**
 * Čáry tras pro chodce – síla 0, pěšiny dne nejsou (building-paths.md – Pravidlo 2); dočasně, než
 * postavy půjdou po síti cest (plán building-paths, Úloha 12). Bez tras (ves bez tras, zahozená
 * data) `null` – postavy jdou krátkým pohybem.
 */
export function routeLinesOf(scene: SceneVillage, cellM: number): PathLine[] | null {
  const list = scene.routes?.list ?? null;
  return list ? routePaths(list, cellM) : null;
}
