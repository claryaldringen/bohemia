// Kostel v útoku ve scéně (plán 2026-12-10-church-attack – Úloha 12; groups.md, řádky 55–56) bez
// Babylonu: plameny na střeše od zapálení výpravou (`SceneChurch.roofFire` – `withWrecks`) do
// `church-fire`, v den zřícení (`roofBurnedDay`) dohořívá střecha mezi zdmi jako požár domu
// (`houseFireState`), vyhořelý kostel bez střech s ohořelými zdmi a zdi, o které se opře žebřík.
// Plameny kreslí ClearingFireRenderer (druh `church-fire` – `churchFireKind`), zdi church-renderer.ts.
import {
  churchFootprintWorld,
  churchLocalToWorld,
  churchParts,
  wallThickness,
  type ChurchPart,
  type Pos,
} from '@bohemia/game';
import type { SceneChurch } from '../church-view';
import type { HeapFire } from './clearing-fire';
import type { FireKind } from './clearing-fire-renderer';
import { FOUNDATION_LIFT_M, type ChurchMeshArrays, type ChurchMeshData } from './church-mesh';
import { houseFireShape } from './house-fire';
import { houseFireState, type ClearingFireState } from './smoke-schedule';
import type { HeightFn } from './village-meshes';

/**
 * Fáze ohně kostela (`HeapFire.order`): `roof` – střecha hoří od zapálení výpravou, dokud ves
 * nedostane `church-fire`; `ruin` – v den zřícení dohořívá střecha mezi zdmi.
 */
export const CHURCH_FIRE_STAGE = { roof: 0, ruin: 1 } as const;
export type ChurchFireStage = (typeof CHURCH_FIRE_STAGE)[keyof typeof CHURCH_FIRE_STAGE];

/** Nejvýš tolik ohňů na všech kostelech scény (návrh Clauda). */
export const MAX_CHURCH_FIRES = 16;
/** Jeden oheň na tolik m hřebene, nejvýš `MAX_FIRES_PER_PART` na část (návrh Clauda). */
const ROOF_FIRE_EVERY_M = 4;
const MAX_FIRES_PER_PART = 4;
/** Velikost ohně (tvar požáru domu – `houseFireShape`): střecha, dohořívající mezi zdmi. */
const ROOF_FIRE_SCALE = 2.4;
const RUIN_FIRE_SCALE = 2;
/** Plameny střechy vyšlehují v polovině výšky střechy (mezi okapem a hřebenem). */
const ROOF_FLAME_RISE = 0.5;
/** Dohořívající střecha leží mezi zdmi – plameny od takového podílu výšky zdi. */
const RUIN_FLAME_OF_WALL = 0.35;
/** Semínko spritů – odliší ohně kostelů od domů a hromad paseky. */
const SEED_BASE = 8_000_000;
/** Sprity jednoho ohně (plameny, jiskry, záře) – tvar požáru domu. */
const FIRE_SPRITES = ((s) => s.flames + s.sparks + 1)(houseFireShape(1));

const NO_FIRE: ClearingFireState = { fire: 0, glow: 0, smoke: 0 };
const FULL_FIRE: ClearingFireState = { fire: 1, glow: 1, smoke: 1 };

/** Pata kostela – nejvyšší místo půdorysu (na svahu zdi sahají pod terén); jako church-renderer.ts. */
export function churchBaseHeight(
  church: Pick<SceneChurch, 'type' | 'dims' | 'position'>,
  height: HeightFn,
): number {
  let base = -Infinity;
  for (const outline of churchFootprintWorld(church.type, church.dims, church.position)) {
    for (const p of outline) base = Math.max(base, height(p.x, p.z));
  }
  return Number.isFinite(base) ? base : height(church.position.x, church.position.z);
}

/** Výška koruny zdi části nad patou kostela (m) – jako model (church-mesh.ts). */
function wallTop(part: ChurchPart): number {
  return FOUNDATION_LIFT_M + part.height;
}

/** Místa ohňů na střeše části (místní souřadnice; `y` nad patou kostela). Bez střechy nic. */
function roofSpots(part: ChurchPart): { x: number; z: number; y: number }[] {
  const s = part.shape;
  const t = wallThickness(part.height);
  const top = wallTop(part);
  if (part.roof === 'none') return [];
  if (s.kind === 'rect') {
    const n = Math.min(MAX_FIRES_PER_PART, Math.max(1, Math.round(s.length / ROOF_FIRE_EVERY_M)));
    // sedlová – mezi okapem a hřebenem (`top + hw`), pultová – u koruny zdi
    const y = part.roof === 'gable' ? top + ROOF_FLAME_RISE * (s.width / 2 + t) : top;
    return Array.from({ length: n }, (_, k) => ({
      x: s.cx - s.length / 2 + ((k + 0.5) / n) * s.length,
      z: s.cz,
      y,
    }));
  }
  // kuželová a koncha – vrchol `top + r + t`
  const rise = ROOF_FLAME_RISE * (s.r + t);
  if (s.kind === 'circle') return [{ x: s.cx, z: s.cz, y: top + rise }];
  return [{ x: s.cx + s.facing * 0.4 * s.r, z: s.cz, y: top + 0.6 * rise }];
}

/** Fáze ohně kostela a den (zapálení, nebo zřícení); nehoří – null. */
function fireOf(c: SceneChurch): { stage: ChurchFireStage; day: number } | null {
  if (!c.built || c.site) return null;
  if (c.roofBurned) {
    return c.roofBurnedDay === undefined
      ? null
      : { stage: CHURCH_FIRE_STAGE.ruin, day: c.roofBurnedDay };
  }
  return c.roofFire === undefined ? null : { stage: CHURCH_FIRE_STAGE.roof, day: c.roofFire };
}

/**
 * Ohně kostelů scény (`HeapFire` – renderer ohně paseky s druhem `churchFireKind`): zapálený
 * výpravou (`roofFire`) hoří na střechách částí (sedlová podél hřebene, kuželová a koncha u vrcholu),
 * vyhořelý v den zřícení (`roofBurnedDay`) dohořívá mezi zdmi. `lift` – výška nad terénem v místě
 * ohně (pata kostela na nejvyšším místě půdorysu). Nejvýš `MAX_CHURCH_FIRES`.
 */
export function churchFires(churches: readonly SceneChurch[], height: HeightFn): HeapFire[] {
  const out: HeapFire[] = [];
  for (const c of churches) {
    const fire = fireOf(c);
    if (!fire) continue;
    const base = churchBaseHeight(c, height);
    // hřeben míří po ose kostela: místní +x je ve světě (cos r, −sin r)
    const yaw = -c.position.rotation;
    const ruin = fire.stage === CHURCH_FIRE_STAGE.ruin;
    let k = 0;
    for (const part of churchParts(c.type, c.dims)) {
      for (const s of roofSpots(part)) {
        const p = churchLocalToWorld(c.position, s.x, s.z);
        const y = ruin ? FOUNDATION_LIFT_M + RUIN_FLAME_OF_WALL * part.height : s.y;
        out.push({
          x: p.x,
          z: p.z,
          yaw,
          scale: ruin ? RUIN_FIRE_SCALE : ROOF_FIRE_SCALE,
          square: `church:${c.id}`,
          seed: SEED_BASE + c.id * 32 + k++,
          order: fire.stage,
          burn: { burnedDay: fire.day },
          lift: base + y - height(p.x, p.z),
        });
      }
    }
  }
  return out.slice(0, MAX_CHURCH_FIRES);
}

/** Klíč ohňů kostelů – mění se jen se zapálením, zřícením a polohou (scéna kreslí jen při změně). */
export function churchFireKey(churches: readonly SceneChurch[]): string {
  return churches
    .flatMap((c) => {
      const fire = fireOf(c);
      if (!fire) return [];
      const { x, z, rotation } = c.position;
      return [`${c.id}:${fire.stage}@${fire.day}:${x}:${z}:${rotation}`];
    })
    .join(',');
}

/**
 * Oheň kostela v herní okamžik `gameDay`: střecha hoří naplno od dne zapálení `day` (výprava ji
 * zapálila v některém taktu toho dne; ves se to dozví až `church-fire` – pak už kostel `roofBurned`),
 * v den zřícení dohořívá jako hořící dům (`houseFireState`).
 */
export function churchFireState(stage: number, day: number, gameDay: number): ClearingFireState {
  if (stage === CHURCH_FIRE_STAGE.ruin) return houseFireState(day, gameDay, 0);
  return gameDay >= day ? FULL_FIRE : NO_FIRE;
}

/** Hořící kostel rendererem ohně paseky – vlastní rozvrh (`churchFireState`), tvar požáru domu. */
export function churchFireKind(dayAt?: (nowMs: number) => number): FireKind {
  return {
    name: 'church-fire',
    capacity: MAX_CHURCH_FIRES * FIRE_SPRITES,
    shape: houseFireShape,
    state: (heap, gameDay) =>
      churchFireState(heap.order, heap.burn.burnedDay ?? Math.floor(gameDay), gameDay),
    ...(dayAt ? { dayAt } : {}),
  };
}

/** Ohořelé zdi: celé zešedlé žárem, od `SOOT_FROM` výšky nahoru čím dál víc sazí (návrh Clauda). */
const CHAR_BASE = 0.62;
const SOOT_FROM = 0.3;
const SOOT_TOP = 0.22;

/**
 * Vyhořelý kostel (`SceneChurch.roofBurned`): bez střech, zdi i kamenné štíty stojí a jsou ohořelé –
 * čím výš, tím tmavší (saze nad okny a u koruny). Okna a vchod beze změny.
 */
export function burnedChurchMesh(data: ChurchMeshData): ChurchMeshData {
  return {
    walls: charred(data.walls),
    roofs: { positions: [], normals: [], colors: [], uvs: [], indices: [] },
    openings: data.openings,
  };
}

function charred(a: ChurchMeshArrays): ChurchMeshArrays {
  let top = 0;
  for (let i = 1; i < a.positions.length; i += 3) top = Math.max(top, a.positions[i]!);
  const span = Math.max(1e-6, (1 - SOOT_FROM) * top);
  const colors = a.colors.slice();
  for (let v = 0; v * 4 < colors.length; v++) {
    const y = a.positions[v * 3 + 1]!;
    const soot = Math.min(1, Math.max(0, (y - SOOT_FROM * top) / span));
    const f = CHAR_BASE * (1 - (1 - SOOT_TOP) * soot);
    for (let c = 0; c < 3; c++) colors[v * 4 + c] = colors[v * 4 + c]! * f;
  }
  return { ...a, colors };
}

/** Zeď části kostela pro scénu: vnější obrys ve světě (uzavřený) a koruna nad patou kostela (m). */
export interface ChurchWall {
  path: readonly Pos[];
  top: number;
  /** Pata kostela (výška terénu) – vrchol zdi je `base + top`. */
  base: number;
}

/** Zdi částí kostela (pořadí jako `churchParts`) – o ně se opírá žebřík. */
export function churchWalls(
  church: Pick<SceneChurch, 'type' | 'dims' | 'position'>,
  height: HeightFn = () => 0,
): ChurchWall[] {
  const base = churchBaseHeight(church, height);
  const outlines = churchFootprintWorld(church.type, church.dims, church.position);
  return churchParts(church.type, church.dims).map((part, i) => ({
    path: outlines[i] ?? [],
    top: wallTop(part),
    base,
  }));
}

/** Žebřík opřený o zeď: pata na zemi, vrchol na koruně zdi, `rise` – výška vrcholu nad patou (m). */
export interface WallLadder {
  foot: Pos;
  top: Pos;
  rise: number;
}

/** Pata žebříku od zdi – podíl výšky (≈ 75° – jako žebřík na hradbě). */
const LADDER_FOOT_OF_RISE = 0.27;

/**
 * Žebřík u zdi nejblíž nosiči `carrier` (plán 2026-12-10-church-attack – Rozhodnutí plánu 3; hra
 * místo neurčuje): vrchol na nejbližším bodě obrysu některé části, pata venku směrem k nosiči.
 * Bez zdí null.
 */
export function ladderAgainstWall(
  walls: readonly ChurchWall[],
  carrier: Pos,
  height: HeightFn,
): WallLadder | null {
  let best: { wall: ChurchWall; at: Pos; along: Pos; d2: number } | null = null;
  for (const wall of walls) {
    const n = wall.path.length;
    for (let i = 0; i < n; i++) {
      const a = wall.path[i]!;
      const b = wall.path[(i + 1) % n]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz;
      const t =
        len2 > 1e-9
          ? Math.min(1, Math.max(0, ((carrier.x - a.x) * dx + (carrier.z - a.z) * dz) / len2))
          : 0;
      const at = { x: a.x + dx * t, z: a.z + dz * t };
      const d2 = (carrier.x - at.x) ** 2 + (carrier.z - at.z) ** 2;
      if (!best || d2 < best.d2) {
        const l = Math.sqrt(len2) || 1;
        best = { wall, at, along: { x: dx / l, z: dz / l }, d2 };
      }
    }
  }
  if (!best) return null;
  // ven k nosiči; stojí-li nosič na zdi, kolmo na ni od středu části
  const d = Math.sqrt(best.d2);
  let out =
    d > 0.1
      ? { x: (carrier.x - best.at.x) / d, z: (carrier.z - best.at.z) / d }
      : { x: best.along.z, z: -best.along.x };
  if (d <= 0.1) {
    const path = best.wall.path;
    const cx = path.reduce((sum, p) => sum + p.x, 0) / path.length;
    const cz = path.reduce((sum, p) => sum + p.z, 0) / path.length;
    if (out.x * (best.at.x - cx) + out.z * (best.at.z - cz) < 0) out = { x: -out.x, z: -out.z };
  }
  const reach = best.wall.top * LADDER_FOOT_OF_RISE;
  const foot = { x: best.at.x + out.x * reach, z: best.at.z + out.z * reach };
  return { foot, top: best.at, rise: best.wall.base + best.wall.top - height(foot.x, foot.z) };
}

/**
 * Výška středu střechy hlavní lodi nad terénem v jejím středu (m) – kam míří zápalné šípy
 * (`ChurchAttackWork.roof` je střed lodi). Bez lodi první část se střechou.
 */
export function churchRoofLift(
  church: Pick<SceneChurch, 'type' | 'dims' | 'position'>,
  height: HeightFn,
): number {
  const parts = churchParts(church.type, church.dims);
  const nave = parts.find((p) => p.kind === 'nave') ?? parts.find((p) => p.roof !== 'none');
  const spots = nave ? roofSpots(nave) : [];
  const y = spots.length > 0 ? Math.max(...spots.map((s) => s.y)) : 0;
  return churchBaseHeight(church, height) + y - height(church.position.x, church.position.z);
}
