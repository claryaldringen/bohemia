import { PIER, detCos, detSin, riverNetwork, riverSpotNear, type Landscape } from '@bohemia/game';
import { HEIGHT_SCALE } from './constants';
import { addBox, addCylinder } from './premium-sites-layout';
import type { ColoredGeometry, HeightFn } from './ore-site-layout';
import type { ScenePier } from '../village-view';

// Molo ve scéně (boats.md – Molo): paluba z prken `PIER.lengthM × PIER.widthM` na kůlech od břehu
// do vody; geometrie z ozdobného přístaviště Splavné řeky (plán Monoxyly a molo, Úloha 5). Čisté
// funkce bez Babylonu (testy), kreslí `PierRenderer`. Rozestavěné molo roste po fázích podle
// `progress`: kůly, pak nosníky, nakonec paluba.

/** Barvy dřeva mola (RGB 0–1) – i závora hlídky (army-renderer.ts). */
export const PIER_WOOD = {
  plank: [0.46, 0.36, 0.25],
  post: [0.33, 0.25, 0.17],
  beam: [0.4, 0.3, 0.2],
} as const;

/** Paluba leží nad hladinou (m) – jako ozdobné přístaviště. */
export const PIER_DECK_ABOVE_WATER_M = 0.45;
/** Počet párů kůlů podél mola. */
export const PIER_POST_PAIRS = 4;
/** Poloviční rozchod kůlů od osy (m). */
const POST_OFFSET_M = 1.05;
/** Hranice průběhu stavby, od které je vidět nosníky a paluba. */
export const PIER_BEAMS_FROM = 1 / 3;
export const PIER_DECK_FROM = 2 / 3;

/** Co je z mola vidět podle průběhu stavby. */
export interface PierStage {
  posts: boolean;
  beams: boolean;
  deck: boolean;
}

/** Fáze stavby: kůly (od začátku) → nosníky → paluba; hotové molo má vše. */
export function pierStage(pier: Pick<ScenePier, 'built' | 'progress'>): PierStage {
  if (pier.built) return { posts: true, beams: true, deck: true };
  return {
    posts: true,
    beams: pier.progress >= PIER_BEAMS_FROM,
    deck: pier.progress >= PIER_DECK_FROM,
  };
}

/** Klíč mola pro porovnání – překreslí se, jen když se změní, co je vidět. */
export function piersKey(piers: readonly ScenePier[]): string {
  return piers
    .map((p) => {
      const stage = pierStage(p);
      return [
        p.id,
        p.position.x,
        p.position.z,
        p.position.rotation,
        stage.beams ? 1 : 0,
        stage.deck ? 1 : 0,
        p.demolition === undefined ? 0 : 1,
      ].join(',');
    })
    .join(';');
}

/**
 * Hladina řeky ve scéně (m) u bodu: úroveň osy sítě řek u nejbližšího místa (`riverSpotNear`,
 * úroveň se mezi body osy mísí) krát převýšení scény; bez řeky do 30 m `fallback`.
 */
export function riverWaterY(
  landscape: Landscape | undefined,
  fallback: (x: number, z: number) => number,
): (x: number, z: number) => number {
  const net = landscape ? riverNetwork(landscape) : null;
  return (x, z) => {
    const spot = net ? riverSpotNear(net, x, z, 30) : null;
    const axis = spot ? net?.axes[spot.river] : undefined;
    const a = axis?.[spot!.segment];
    const b = axis?.[spot!.segment + 1];
    if (!a || !b) return fallback(x, z);
    return (a.level + (b.level - a.level) * spot!.t) * HEIGHT_SCALE;
  };
}

/**
 * Síť mol: `height` je hladký terén, `waterY(x, z)` hladina vody u konce mola (m ve scéně).
 * Paluba začíná tam, kde břeh sklesne skoro k její úrovni (terén je ve scéně převýšený), a končí
 * na špici mola ve vodě (`PIER.lengthM` od pevného konce).
 */
export function pierGeometry(
  piers: readonly ScenePier[],
  height: HeightFn,
  waterY: (x: number, z: number) => number,
): ColoredGeometry {
  const out: ColoredGeometry = { positions: [], colors: [], indices: [] };
  for (const pier of piers) {
    const { x, z, rotation } = pier.position;
    const dx = detSin(rotation);
    const dz = detCos(rotation);
    const tipX = x + dx * PIER.lengthM;
    const tipZ = z + dz * PIER.lengthM;
    const level = waterY(tipX, tipZ);
    const deckY = level + PIER_DECK_ABOVE_WATER_M;
    let start = 0;
    while (start < PIER.lengthM && height(x + dx * start, z + dz * start) > deckY - 0.1) {
      start += 0.25;
    }
    start = Math.max(0, start - 0.8);
    const length = PIER.lengthM - start;
    const stage = pierStage(pier);
    const angle = rotation;
    if (stage.posts) {
      for (let s = 0; s < PIER_POST_PAIRS; s++) {
        const along = start + 0.4 + (s / (PIER_POST_PAIRS - 1)) * (length - 0.8);
        for (const side of [-1, 1]) {
          const px = x + dx * along + dz * side * POST_OFFSET_M;
          const pz = z + dz * along - dx * side * POST_OFFSET_M;
          const bottom = Math.min(height(px, pz), level) - 0.6;
          addCylinder(
            out,
            px,
            bottom,
            pz,
            0.11,
            deckY + 0.3 - bottom,
            6,
            PIER_WOOD.post,
            PIER_WOOD.post,
          );
        }
      }
    }
    const cx = x + dx * (start + length / 2);
    const cz = z + dz * (start + length / 2);
    if (stage.beams && !stage.deck) {
      // nosníky po stranách – paluba je ještě bez prken
      for (const side of [-1, 1]) {
        addBox(
          out,
          cx + dz * side * 0.8,
          deckY - 0.1,
          cz - dx * side * 0.8,
          0.16,
          0.16,
          length,
          angle,
          PIER_WOOD.beam,
        );
      }
    }
    if (stage.deck) {
      addBox(out, cx, deckY, cz, PIER.widthM, 0.14, length, angle, PIER_WOOD.plank);
    }
  }
  return out;
}
