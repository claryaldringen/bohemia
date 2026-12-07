// Síť chůze ve scéně jde klientovi jen při změně (roads-v2 plán, Úloha 4a; plán cest ke stavbám,
// Úlohy 12 a 13): klient v dotazu na ves pošle klíč, který má, server při shodě pošle jen klíč
// a klient drží poslední. Trasy domácností ani vyšlapanost se nedoručují – postavy chodí po síti
// cest a posledním kusem (building-paths.md – Pravidla 2 a 7).

import {
  obstaclesOf,
  villageNetWalk,
  villageWalkNet,
  walkKeyOf,
  walkNetFieldKey,
  walkNetFieldOf,
  type Landscape,
  type ObstacleLayer,
  type VillageState,
  type Walk,
  type WalkNetField,
} from '@bohemia/game';
import type { SceneVillage } from './village-view-scene-types';

/** Klíče, které klient má – příloha dotazu na ves. */
export interface KnownSceneData {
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

/** Sítě chůze pro odhady v pohledu na ves v paměti procesu podle krajiny (jedna ves na krajinu). */
const viewNets = new WeakMap<Landscape, { key: string; net: ReturnType<typeof villageWalkNet> }>();

/**
 * Odhad chůze v pohledu na ves (cena vylepšení cest, opevnění a stezky – building-paths.md,
 * pravidlo 6): `villageNetWalk` jako na serveru, síť chůze v paměti podle krajiny a otisku mapy
 * (`walkKeyOf`) – mřížka chodců se nestaví s každým pohledem (jako `sceneWalkNet`), až při první
 * chůzi.
 */
export function viewNetWalk(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
): Walk {
  return villageNetWalk(state, day, landscape, obstacles, () => {
    const key = walkKeyOf(state, day);
    const known = viewNets.get(landscape);
    if (known?.key === key) return known.net;
    const net = villageWalkNet(state, day, landscape, obstacles, false);
    viewNets.set(landscape, { key, net });
    return net;
  });
}

/** Klíč sítě chůze pohledu (pro dotaz na ves). */
export function knownSceneData(scene: SceneVillage | undefined): KnownSceneData {
  return scene?.walkNet && scene.walkNet.field !== null ? { walkNetKey: scene.walkNet.key } : {};
}

/** Server: síť chůze, kterou klient už má (`known`), se neposílá (jen klíč). */
export function trimKnownSceneData(scene: SceneVillage, known: KnownSceneData): SceneVillage {
  const sameNet =
    scene.walkNet !== undefined &&
    known.walkNetKey !== undefined &&
    scene.walkNet.key === known.walkNetKey;
  if (!sameNet || !scene.walkNet) return scene;
  return { ...scene, walkNet: { key: scene.walkNet.key, field: null } };
}

/** Klient: server síť chůze vynechal, ale předchozí pohled ji nemá (zahozeno). */
export function lostSceneData(received: SceneVillage, kept: SceneVillage): boolean {
  return received.walkNet?.field === null && !kept.walkNet;
}

/** Klient: doplní vynechanou síť chůze z předchozího pohledu (téhož klíče). */
export function keepSceneData(
  next: SceneVillage,
  previous: SceneVillage | undefined,
): SceneVillage {
  const net = next.walkNet;
  if (net === undefined || net.field !== null) return next;
  const rest: SceneVillage = { ...next };
  delete rest.walkNet;
  const old = previous?.walkNet;
  if (old && old.field !== null && old.key === net.key) rest.walkNet = old;
  return rest;
}
