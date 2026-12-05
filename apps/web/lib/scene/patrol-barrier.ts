import type { PatrolSpotView, Pos } from '@bohemia/game';
import { unit } from './army';
import type { ModelInstance } from './instanced-model';
import { journeyFormation, type SceneJourney } from './journey-riders';
import type { HeightFn } from './ore-site-layout';

// Závora hlídky ve scéně (patrols.md – Co hráč vidí; plán 2026-12-05-patrols – Úloha 9): u
// stojícího hloučku hlídky (`PatrolSpotView` – bod registru hlídek) za každým blokovaným směrem
// dva kůly a břevno napříč směrem k cíli `target` (branka dvorce vsi mapy). Závora proti cestě
// dovnitř stojí na straně od cíle (odtud poutníci dovnitř přicházejí), proti cestě ven na straně
// k cíli; hlouček je mezi nimi. Čisté funkce bez Babylonu (testy, sceneJourneysOf) – kreslí
// army-renderer.ts dřevem jako molo (`PIER_WOOD`).

/** Rozměry závory (m) – návrh Clauda, jen vzhled. */
export const PATROL_BARRIER = {
  /** Rozchod kůlů přes cestu. */
  postGapM: 3.4,
  /** Délka břevna – přečnívá kůly. */
  beamLengthM: 4.2,
  /** Průměr kůlu a břevna. */
  postDiameterM: 0.2,
  beamDiameterM: 0.18,
  /** Výška osy břevna nad patou vyššího kůlu. */
  beamM: 1.0,
  /** Kůl přečnívá osu břevna. */
  postAboveM: 0.18,
  /** Volno mezi krajním mužem hloučku a závorou. */
  clearM: 1.6,
  /** Kůň přečnívá místo jezdce (půl délky koně). */
  horseM: 1.3,
} as const;

/** Závora ve scéně: střed břevna na zemi a natočení (`rotationY` – osa +Z míří k cíli směru). */
export interface PatrolBarrier {
  pos: Pos;
  facing: number;
}

/**
 * Závory stojícího hloučku hlídky `j` podle bodu registru `spot`: jedna za každý blokovaný směr,
 * kolmo na směr k cíli, za krajním mužem hloučku (rozestavení `journeyFormation` – dosah nezávisí
 * na natočení). Hlídka přesně na cíli – směr k severu (jako `unit`). Bez blokování nic.
 */
export function patrolBarriers(j: SceneJourney, spot: PatrolSpotView): PatrolBarrier[] {
  const dir = unit(spot.target.x - j.pos.x, spot.target.z - j.pos.z);
  const facing = Math.atan2(dir.x, dir.z);
  let reach = 0;
  for (const p of journeyFormation(j, { x: 0, z: 1 })) {
    const r = Math.hypot(p.x - j.pos.x, p.z - j.pos.z) + (p.mounted ? PATROL_BARRIER.horseM : 0);
    reach = Math.max(reach, r);
  }
  const offset = reach + PATROL_BARRIER.clearM;
  const at = (side: number): PatrolBarrier => ({
    pos: { x: j.pos.x + dir.x * offset * side, z: j.pos.z + dir.z * offset * side },
    facing,
  });
  return [...(spot.inward ? [at(-1)] : []), ...(spot.outward ? [at(1)] : [])];
}

/** Klíč závor – stejný klíč = scéna je nepřestavuje. */
export function barriersKey(barriers: readonly PatrolBarrier[]): string {
  return barriers
    .map((b) => `${b.pos.x.toFixed(2)},${b.pos.z.toFixed(2)},${b.facing.toFixed(3)}`)
    .join('|');
}

/**
 * Instance dílů závor: kůly (pata na zemi, výška `scaleY` – model kůlu je vysoký 1 m) a břevno
 * (osa podél místní X, vodorovně ve výšce `beamM` nad patou vyššího kůlu – nižší kůl je delší).
 */
export function barrierInstances(
  barriers: readonly PatrolBarrier[],
  height: HeightFn,
): { posts: ModelInstance[]; beams: ModelInstance[] } {
  const posts: ModelInstance[] = [];
  const beams: ModelInstance[] = [];
  const half = PATROL_BARRIER.postGapM / 2;
  for (const b of barriers) {
    // místní osa X po natočení `facing` (rotationY): (cos, −sin)
    const ax = Math.cos(b.facing);
    const az = -Math.sin(b.facing);
    const ends = [-1, 1].map((s) => {
      const x = b.pos.x + ax * half * s;
      const z = b.pos.z + az * half * s;
      return { x, z, y: height(x, z) };
    });
    const beamY = Math.max(...ends.map((e) => e.y)) + PATROL_BARRIER.beamM;
    for (const e of ends) {
      posts.push({
        x: e.x,
        y: e.y,
        z: e.z,
        rotationY: b.facing,
        scale: 1,
        scaleY: beamY + PATROL_BARRIER.postAboveM - e.y,
      });
    }
    beams.push({ x: b.pos.x, y: beamY, z: b.pos.z, rotationY: b.facing, scale: 1 });
  }
  return { posts, beams };
}
