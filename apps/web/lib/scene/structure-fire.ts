// Hořící ohrada ve scéně (plán 2026-12-10-wooden-fire – Úloha 8) bez Babylonu: plameny na přístřešku
// a po plotu od zapálení útokem (`ScenePen.burning` – `withWrecks` ve vsi vlastníka, `seenVillageOf`
// na cizí mapě) do dne, kdy se to ves dozví – pak ohrada ze stavu vsi zmizí a oheň s ní. Plameny
// kreslí ClearingFireRenderer (druh `structure-fire` – `structureFireKind`), tvar jako požár domu.
// Modla a svatyně přibudou s Úlohou 10.
import type { HeapFire } from './clearing-fire';
import type { FireKind } from './clearing-fire-renderer';
import { houseFireShape } from './house-fire';
import type { PenLayout } from './pen-layout';
import type { ClearingFireState } from './smoke-schedule';

/** Hořící ohrada: id, rozmístění (`PenLayout` – přístřešek a kůly plotu) a den zapálení. */
export interface BurningPen {
  id: number;
  layout: PenLayout;
  day: number;
}

/** Nejvýš tolik ohňů na všech hořících ohradách scény (návrh Clauda). */
export const MAX_STRUCTURE_FIRES = 16;
/** Ohňů na jednu ohradu: jeden na přístřešku a nejvýš tolik po plotu (návrh Clauda). */
const FENCE_FIRES_PER_PEN = 3;
/** Velikost ohně (tvar požáru domu – `houseFireShape`): přístřešek, plot. */
const SHELTER_FIRE_SCALE = 1.8;
const FENCE_FIRE_SCALE = 1.2;
/** Výška ohně nad terénem (m): střecha přístřešku, plot sahá málo nad zem. */
const SHELTER_LIFT_M = 1.6;
const FENCE_LIFT_M = 0.3;
/** Semínko spritů – odliší ohně ohrad od domů, kostelů a hromad paseky. */
const SEED_BASE = 9_000_000;
/** Sprity jednoho ohně (plameny, jiskry, záře) – tvar požáru domu. */
const FIRE_SPRITES = ((s) => s.flames + s.sparks + 1)(houseFireShape(1));

const NO_FIRE: ClearingFireState = { fire: 0, glow: 0, smoke: 0 };
const FULL_FIRE: ClearingFireState = { fire: 1, glow: 1, smoke: 1 };

/**
 * Ohně hořících ohrad (`HeapFire`): jeden přímo na přístřešku a až `FENCE_FIRES_PER_PEN` rovnoměrně
 * po kůlech plotu (bez kůlů branky). `lift` je výška ohně nad terénem v místě ohně.
 * Nejvýš `MAX_STRUCTURE_FIRES`.
 */
export function structureFires(pens: readonly BurningPen[]): HeapFire[] {
  const out: HeapFire[] = [];
  for (const pen of pens) {
    const { shelter } = pen.layout;
    const fire = (
      x: number,
      z: number,
      k: number,
      scale: number,
      liftM: number,
      yaw: number,
    ): HeapFire => ({
      x,
      z,
      yaw,
      scale,
      square: `pen:${pen.id}`,
      seed: SEED_BASE + pen.id * 8 + k,
      order: 0,
      burn: { burnedDay: pen.day },
      lift: liftM,
    });
    out.push(fire(shelter.x, shelter.z, 0, SHELTER_FIRE_SCALE, SHELTER_LIFT_M, shelter.rotation));
    const posts = pen.layout.fence.runs.flatMap((run) => run.posts).filter((p) => !p.gate);
    const n = Math.min(FENCE_FIRES_PER_PEN, posts.length);
    for (let k = 0; k < n; k++) {
      const p = posts[Math.floor(((k + 0.5) / n) * posts.length)]!;
      out.push(fire(p.x, p.z, k + 1, FENCE_FIRE_SCALE, FENCE_LIFT_M, 0));
    }
  }
  return out.slice(0, MAX_STRUCTURE_FIRES);
}

/** Klíč ohňů ohrad – mění se jen se zapálením a polohou (scéna kreslí jen při změně). */
export function structureFireKey(pens: readonly BurningPen[]): string {
  return pens.map((p) => `${p.id}@${p.day}:${p.layout.shelter.x}:${p.layout.shelter.z}`).join(',');
}

/**
 * Oheň ohrady v herní okamžik `gameDay`: hoří naplno od dne zapálení `day` (výprava ji zapálila
 * v některém taktu toho dne); až ves dostane událost, ohrada ze stavu vsi zmizí.
 */
export function structureFireState(day: number, gameDay: number): ClearingFireState {
  return gameDay >= day ? FULL_FIRE : NO_FIRE;
}

/** Hořící ohrada rendererem ohně paseky – vlastní rozvrh (`structureFireState`), tvar požáru domu. */
export function structureFireKind(dayAt?: (nowMs: number) => number): FireKind {
  return {
    name: 'structure-fire',
    capacity: MAX_STRUCTURE_FIRES * FIRE_SPRITES,
    shape: houseFireShape,
    state: (heap, gameDay) =>
      structureFireState(heap.burn.burnedDay ?? Math.floor(gameDay), gameDay),
    ...(dayAt ? { dayAt } : {}),
  };
}
