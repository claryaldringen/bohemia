// Sarančata ve scéně bez Babylonu (disasters.md – Sarančata, Líhně, Ve scéně): kde se líhně
// vybíjejí – díly nejblíž vsi, na nich příkopy s ohni po okraji, slepice na dílech do 100 m od
// obydlí a lidé s holemi. Čisté funkce: stejný vstup dá stejné místo, takže příkopy, které kreslí
// renderer, a lidé, které rozmístí plán postav, sedí na sebe. Tvar mraku v den sednutí.
import { LOCUSTS } from '@bohemia/game';
import type { SceneFieldPart, SceneVillage } from '../village-view';
import { hash01 } from './smoke-schedule';

export interface Point {
  x: number;
  z: number;
}

/** Nejvýš tolik dílů s příkopy a ohni a tolik slepic ve scéně. */
export const MAX_TRENCH_PARTS = 6;
export const MAX_HENS = 14;
/** Ohně v příkopu: rozestup (m) a o kolik je příkop kratší než strana dílu. */
export const FIRE_SPACING_M = 3.2;
const TRENCH_INSET_M = 2;
/** Kolik postav s holemi nejvýš (míst je tolik, co dílů × 3). */
export const BEATERS_PER_PART = 3;
/** Mrak: počet kusů, poloměr (m) a výška nad zemí (m od – do). */
export const CLOUD = { pieces: 1600, radiusM: 120, lowM: 8, highM: 46 } as const;

/** Díly, na kterých se líhně hledají: osetá a připravená pole a louky (ne sklizená, ne zakládaná). */
function isHatchPart(part: SceneFieldPart): boolean {
  return (
    part.stage === 'sown' ||
    part.stage === 'ready' ||
    part.look === 'meadow' ||
    part.look === 'pasture' ||
    part.look === 'young-fallow'
  );
}

function villageCentre(dwellings: SceneVillage['dwellings']): Point {
  const homes = dwellings.filter((d) => d.built && d.inhabited !== false);
  const list = (homes.length > 0 ? homes : dwellings).map((d) => d.position);
  if (list.length === 0) return { x: 0, z: 0 };
  return {
    x: list.reduce((s, p) => s + p.x, 0) / list.length,
    z: list.reduce((s, p) => s + p.z, 0) / list.length,
  };
}

/** Díly líhní nejblíž středu vsi (nejvýš `MAX_TRENCH_PARTS`; při shodě podle polohy). */
export function hatchParts(
  fields: SceneVillage['fields'],
  dwellings: SceneVillage['dwellings'],
): SceneFieldPart[] {
  const c = villageCentre(dwellings);
  return fields
    .flatMap((f) => f.parts)
    .filter(isHatchPart)
    .map((p) => ({ p, d: Math.hypot(p.x - c.x, p.z - c.z) }))
    .sort((a, b) => a.d - b.d || a.p.x - b.p.x || a.p.z - b.p.z)
    .slice(0, MAX_TRENCH_PARTS)
    .map((e) => e.p);
}

/** Příkop po okraji dílu: střed, délka (m), natočení (rad, podél osy) a ohně v něm. */
export interface Trench {
  x: number;
  z: number;
  length: number;
  rotation: number;
  fires: Point[];
}

/**
 * Příkopy s ohni: na každém dílu jedna strana (ze seedu dílu), kus dovnitř od okraje. Ohně stojí
 * v řadě po `FIRE_SPACING_M`.
 */
export function trenchesOf(parts: readonly SceneFieldPart[]): Trench[] {
  return parts.map((part, i) => {
    const side = Math.floor(hash01(part.id ?? i, 3, 41) * 4);
    const turn = part.rotation ?? 0;
    const dirs = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const;
    const [dx, dz] = dirs[side]!;
    // směr strany otočený s natočením dílu
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const nx = dx * c - dz * s;
    const nz = dx * s + dz * c;
    const half = part.size / 2 - TRENCH_INSET_M;
    const x = part.x + nx * half;
    const z = part.z + nz * half;
    // příkop vede podél strany (kolmo na normálu)
    const ax = -nz;
    const az = nx;
    const length = Math.max(4, part.size - 2 * TRENCH_INSET_M - 2);
    const count = Math.max(1, Math.floor(length / FIRE_SPACING_M));
    const fires = Array.from({ length: count }, (_, k) => {
      const t = (k + 0.5) / count - 0.5;
      return { x: x + ax * t * length, z: z + az * t * length };
    });
    return { x, z, length, rotation: Math.atan2(ax, az), fires };
  });
}

/** Slepice: poloha a natočení. */
export interface Hen extends Point {
  rotation: number;
}

/**
 * Slepice na polích u obydlí: na dílech, které leží do `LOCUSTS.hatch.chickenM` od některého
 * obydlí (střed dílu), po dvou na díl; nejvýš `MAX_HENS`.
 */
export function hensOf(parts: readonly SceneFieldPart[], homes: readonly Point[]): Hen[] {
  const out: Hen[] = [];
  for (const part of parts) {
    if (!homes.some((h) => Math.hypot(h.x - part.x, h.z - part.z) <= LOCUSTS.hatch.chickenM)) {
      continue;
    }
    for (let k = 0; k < 2; k++) {
      if (out.length >= MAX_HENS) return out;
      const seed = (part.id ?? 0) * 7 + k;
      const spread = part.size * 0.35;
      out.push({
        x: part.x + (hash01(seed, 5, 51) - 0.5) * 2 * spread,
        z: part.z + (hash01(seed, 6, 51) - 0.5) * 2 * spread,
        rotation: hash01(seed, 7, 51) * Math.PI * 2,
      });
    }
  }
  return out;
}

/** Klíč vybíjení líhní – scéna se přestaví jen při změně (díly, příkopy, slepice). */
export function hatchKey(parts: readonly SceneFieldPart[], homes: readonly Point[]): string {
  return `${parts.map((p) => `${p.id ?? ''}:${p.x}:${p.z}`).join(',')}|${homes.length}`;
}

/** Kus mraku: poloha vůči středu vsi, výška nad zemí a rozměr. */
export interface CloudPiece {
  x: number;
  y: number;
  z: number;
  size: number;
  rotation: number;
}

/** Mrak v den sednutí: kusy rozptýlené v kruhu, hustší ve středu (tvar ze seedu). */
export function cloudPieces(seed: number): CloudPiece[] {
  return Array.from({ length: CLOUD.pieces }, (_, i) => {
    const angle = hash01(seed, i, 61) * Math.PI * 2;
    const r = hash01(seed, i, 62) * CLOUD.radiusM; // hustší uprostřed
    return {
      x: Math.cos(angle) * r,
      z: Math.sin(angle) * r,
      y: CLOUD.lowM + hash01(seed, i, 63) * (CLOUD.highM - CLOUD.lowM),
      size: 0.5 + hash01(seed, i, 64) * 0.9,
      rotation: hash01(seed, i, 65) * Math.PI,
    };
  });
}
