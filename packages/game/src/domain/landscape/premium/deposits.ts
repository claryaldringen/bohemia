import { detCos, detSin, length2 } from '../det-math';
import { distanceToMask, smoothstep } from '../grid';
import { transferHeights } from '../quantize';
import { createRandom, deriveSeed, type Random } from '../random';
import { buildRelief } from '../relief';
import { streamCenterline, streamStations } from '../stream-geometry';
import type { Terrain } from '../terrain';
import {
  CELL_SIZE_M,
  promontoriesOf,
  SURFACE_CODES,
  type Landscape,
  type Promontory,
} from '../types';
import { tileCenterWorld, tileOfWorldPoint } from '../world';
import type { PremiumPass, PremiumPassContext } from './generate';
import { ellipseOutline, type WorldPoint } from './geometry';
import { hasPremiumAsset, premiumAssetSize } from './assets';
import {
  cellPointWorld,
  heightAtCell,
  passAssetInputOf,
  passAssetInputOfTerrain,
  passHighland,
  PASS_ASSETS,
  pickSite,
  planInputOf,
  planInputOfTerrain,
  range,
  reliefKeep,
  type PassAssetInput,
  type PlanInput,
} from './relief';
import { landRegion, SPUR } from './river';
import type { PremiumSite } from './types';

// Prémiové typy nalezišť (premium-landscapes.md – Typy krajin): stavební kámen (lom ve skalní
// stěně), hluboká ložiska zlata (shluk zlatých výchozů na paseče), bohatá železná ruda
// (rudiště) a dobrá keramická hlína (hliniště u potoka). Stěna lomu mění terén (jen server při
// generování), kde leží, je čistá funkce vody a místa vsi (`quarryPlan`); ložisko zlata terén
// nemění a jeho místo je čistá funkce vody, místa vsi a výšek s přesností prohlížeče
// (`goldPlan`) – prvky typu i kameny ve vrstvě překážek (`obstacles/premium-rocks.ts`) z nich
// najde i prohlížeč.
// Rudiště a hliniště jsou jen místa v průměrné krajině. Naleziště jsou zatím data a vzhled,
// mechanika přijde později. Hodnoty jsou návrh Clauda, doladí je kalibrace.

const MEADOW = SURFACE_CODES.meadow;
const FOREST = SURFACE_CODES.forest;
const WATER = SURFACE_CODES.water;

/** Prvek reliéfu s osou: střed (políčko) a jednotkový směr ke vsi (`toward`) a podél (`along`). */
export interface AxisPlan {
  readonly x: number;
  readonly y: number;
  readonly toward: { readonly x: number; readonly y: number };
  readonly along: { readonly x: number; readonly y: number };
}

function axisPlan(
  center: { x: number; y: number } | null,
  village: { x: number; y: number },
): AxisPlan | null {
  if (!center) return null;
  const length = length2(village.x - center.x, village.y - center.y);
  const toward = { x: (village.x - center.x) / length, y: (village.y - center.y) / length };
  return { ...center, toward, along: { x: -toward.y, y: toward.x } };
}

/** Bod plánu posunutý o `u` políček ke vsi a `v` podél (políčka). */
function axisPoint(plan: AxisPlan, u: number, v: number): { x: number; y: number } {
  return {
    x: plan.x + plan.toward.x * u + plan.along.x * v,
    y: plan.y + plan.toward.y * u + plan.along.y * v,
  };
}

/** Souřadnice políčka v osách plánu (políčka): `u` ke vsi, `v` podél. */
function axisCoordinates(plan: AxisPlan, x: number, y: number): { u: number; v: number } {
  const dx = x - plan.x;
  const dy = y - plan.y;
  return {
    u: dx * plan.toward.x + dy * plan.toward.y,
    v: dx * plan.along.x + dy * plan.along.y,
  };
}

/** Bod v osách plánu (políčka) ve světě (m). */
export function axisWorld(
  l: Pick<Landscape, 'size' | 'cellSizeM'>,
  plan: AxisPlan,
  u: number,
  v: number,
): WorldPoint {
  const p = axisPoint(plan, u, v);
  return cellPointWorld(l, p.x, p.y);
}

/** Souřadnice bodu světa (m) v osách plánu (políčka). */
export function axisCoordinatesOfWorld(
  l: Pick<Landscape, 'size' | 'cellSizeM'>,
  plan: AxisPlan,
  wx: number,
  wz: number,
): { u: number; v: number } {
  const half = (l.size * l.cellSizeM) / 2;
  return axisCoordinates(plan, (wx + half) / l.cellSizeM - 0.5, (wz + half) / l.cellSizeM - 0.5);
}

/** Obdélník v osách plánu (políčka) ve světě. */
function axisRect(
  l: Landscape,
  plan: AxisPlan,
  [u0, u1]: readonly [number, number],
  [v0, v1]: readonly [number, number],
): WorldPoint[] {
  return [
    axisWorld(l, plan, u0, v0),
    axisWorld(l, plan, u1, v0),
    axisWorld(l, plan, u1, v1),
    axisWorld(l, plan, u0, v1),
  ];
}

// ── Stavební kámen a vápenec ─────────────────────────────────────────────────────────────────

/**
 * Lom ve skalní stěně (návrh Clauda): stěna `2 × halfLengthM` dlouhá a `heightM` vysoká
 * `distanceM` od vsi (nejraději `targetM`), čelem ke vsi – terén za stěnou se zvedne
 * (plně `backFullM`, do `backFadeM` dozní), čelo spadne na `faceM`, konce stěny dozní na
 * `endFadeM`. Podél čela skalní výchozy po `rockStepM` a pod ním suť (vrstva překážek).
 */
export const QUARRY = {
  distanceM: [550, 900],
  targetM: 700,
  halfLengthM: 120,
  heightM: [13, 17],
  faceM: 12,
  backFullM: 75,
  backFadeM: 120,
  endFadeM: 60,
  waterMinCells: 12,
  edgeMinCells: 16,
  /** Lom (prvek): pás od hrany stěny (záporné – za ní) k úpatí se sutí (m). */
  stripM: [-6, 24],
  rockStepM: 8,
  /** Kontrola typu: stěna aspoň tolik m (terén za hranou − pod čelem). */
  minWallM: 10,
  /**
   * Na nivě, Skalním meandru a soutoku skalní stěna (`cliffWallsOf`) aspoň tento podíl čela
   * (`2 × halfLengthM`) – jinak by zbytek čela byl sráz bez skal a lom se nevejde (návrh Clauda).
   */
  minFaceShare: 0.9,
} as const;

/**
 * Lom na mapě s ostrožnou nad řekou (niva, Skalní meandr, soutok – premium-landscapes.md,
 * Dorovnání assety; návrh Clauda 2. 12. 2026): zvednutá stěna lomu nesmí sáhnout na plošinu
 * ostrožny a její okolí (`plateauCells` od obrysu, i rovina města Krumlova), na šíji a hřbet za ní
 * k vrchovině (pás `ridgeHalfCells` od osy, od středu plošiny `ridgeCells` za konec šíje) ani do
 * pásu cesty od vsi na plošinu (`routeHalfCells` od úsečky vsi ke středu plošiny) – tam hlídá
 * kontrola typu přístup na plošinu a testy tvaru vůz po šíji a hrdlo bez stěny. Skalní svah údolí
 * jinde je pro lom přirozené místo. Políčka.
 */
export const QUARRY_SPUR_CLEAR = {
  plateauCells: 10,
  ridgeCells: 30,
  ridgeHalfCells: 30,
  routeHalfCells: 8,
} as const;

/** Ostrožny, kterým se lom vyhne – nad řekou prémiových typů (`QUARRY_SPUR_CLEAR`). */
const QUARRY_CLEAR_KINDS: ReadonlySet<Promontory['kind']> = new Set<Promontory['kind']>([
  'confluence',
  'meander-spur',
  'floodplain-terrace',
]);

/** Leží bod uvnitř mnohoúhelníku (políčka)? */
function insideCells(outline: readonly { x: number; y: number }[], x: number, y: number): boolean {
  let inside = false;
  for (let k = 0, m = outline.length - 1; k < outline.length; m = k++) {
    const p = outline[k]!;
    const q = outline[m]!;
    if (p.y > y !== q.y > y && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Vzdálenost bodu od úsečky (políčka). */
function segmentDistance(
  x: number,
  y: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / l2));
  return length2(a.x + t * dx - x, a.y + t * dy - y);
}

/**
 * Políčka, kam stěna lomu nesmí (`QUARRY_SPUR_CLEAR`) – plošiny ostrožen nad řekou s okolím,
 * šíje s hřbetem a pás cesty od vsi na plošinu; mapa bez takové ostrožny null.
 */
export function quarryKeepOut(
  input: PlanInput,
  promontories: readonly Promontory[],
): Uint8Array | null {
  const spurs = promontories.filter((p) => QUARRY_CLEAR_KINDS.has(p.kind));
  if (spurs.length === 0) return null;
  const C = QUARRY_SPUR_CLEAR;
  const { size, villageSite: village } = input;
  const plateau = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    for (const p of spurs) {
      if (insideCells(p.outline, x, y) || (p.town && insideCells(p.town.outline, x, y))) {
        plateau[i] = 1;
      }
    }
  }
  const toPlateau = distanceToMask(plateau, size);
  const keep = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) {
    if (toPlateau[i]! <= C.plateauCells) keep[i] = 1;
  }
  for (const p of spurs) {
    const [n0, n1] = p.neck;
    const mid = { x: (n0.x + n1.x) / 2, y: (n0.y + n1.y) / 2 };
    const a = length2(mid.x - p.center.x, mid.y - p.center.y);
    const dir = a > 0 ? { x: (mid.x - p.center.x) / a, y: (mid.y - p.center.y) / a } : null;
    const ridgeEnd = a + SPUR.neckLength + C.ridgeCells;
    for (let i = 0; i < size * size; i++) {
      if (keep[i]) continue;
      const dx = (i % size) - p.center.x;
      const dy = Math.floor(i / size) - p.center.y;
      const u = dir ? dx * dir.x + dy * dir.y : -1;
      const w = dir ? Math.abs(-dx * dir.y + dy * dir.x) : Infinity;
      if (
        (u >= 0 && u <= ridgeEnd && w <= C.ridgeHalfCells) ||
        segmentDistance(i % size, Math.floor(i / size), village, p.center) <= C.routeHalfCells
      ) {
        keep[i] = 1;
      }
    }
  }
  return keep;
}

/**
 * Lom – čistá funkce vody, místa vsi a ostrožen: na mapě s ostrožnou nad řekou celá zvednutá
 * stěna (za hranou `backFullM` + `backFadeM`, konce `endFadeM`) mimo `quarryKeepOut`.
 */
export function quarryPlan(
  input: PlanInput,
  promontories: readonly Promontory[] = [],
): AxisPlan | null {
  const Q = QUARRY;
  const keepOut = quarryKeepOut(input, promontories);
  const back = (Q.backFullM + Q.backFadeM) / CELL_SIZE_M;
  const face = Q.faceM / CELL_SIZE_M;
  const side = (Q.halfLengthM + Q.endFadeM) / CELL_SIZE_M;
  // celá zvednutá stěna (políčka v osách lomu) mimo zakázaná políčka
  const clear = (x: number, y: number, t: { x: number; y: number }): boolean => {
    for (let u = -Math.ceil(back); u <= Math.ceil(face); u++) {
      for (let v = -Math.ceil(side); v <= Math.ceil(side); v++) {
        if (keepOut && inMask(keepOut, input.size, x + t.x * u - t.y * v, y + t.y * u + t.x * v)) {
          return false;
        }
      }
    }
    return true;
  };
  const center = pickSite(input, {
    distanceM: Q.distanceM,
    targetM: Q.targetM,
    waterMinCells: Q.waterMinCells,
    edgeMinCells: Q.edgeMinCells,
    reachCells: back,
    ...(keepOut ? { fits: clear } : {}),
  });
  return axisPlan(center, input.villageSite);
}

/** Podíl výšky stěny podél lomu (`v` políčka od středu) – konce dozní na `endFadeM`. */
function quarryAlong(v: number): number {
  const half = QUARRY.halfLengthM / CELL_SIZE_M;
  return 1 - smoothstep((Math.abs(v) - half) / (QUARRY.endFadeM / CELL_SIZE_M));
}

/** Stěna lomu: terén za hranou zvednutý o výšku stěny (vodu a rovinu vsi nemění). */
function sculptQuarry(terrain: Terrain, plan: AxisPlan, random: Random): void {
  const { size, heights, villageSite } = terrain;
  const Q = QUARRY;
  const height = range(random, Q.heightM);
  const half = Q.halfLengthM / CELL_SIZE_M;
  const face = Q.faceM / CELL_SIZE_M;
  const backFull = Q.backFullM / CELL_SIZE_M;
  const backFade = Q.backFadeM / CELL_SIZE_M;
  const endFade = Q.endFadeM / CELL_SIZE_M;
  const waterDistance = distanceToMask(terrain.water, size);
  for (let i = 0; i < size * size; i++) {
    if (terrain.water[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const { u, v } = axisCoordinates(plan, x, y);
    if (u >= face || u <= -(backFull + backFade) || Math.abs(v) >= half + endFade) continue;
    const along = quarryAlong(v);
    const across = u > 0 ? 1 - smoothstep(u / face) : 1 - smoothstep((-u - backFull) / backFade);
    const raise = height * along * across;
    if (raise <= 0) continue;
    heights[i] = heights[i]! + raise * reliefKeep(x, y, villageSite, waterDistance[i]!);
  }
}

/** Výška stěny lomu (m): průměr rozdílu terénu za hranou a pod čelem podél stěny. */
export function quarryWallHeight(l: Landscape, plan: AxisPlan): number {
  const half = QUARRY.halfLengthM / CELL_SIZE_M;
  const samples = 9;
  let sum = 0;
  for (let k = 0; k < samples; k++) {
    const v = -0.8 * half + (1.6 * half * k) / (samples - 1);
    const back = axisPoint(plan, -1.5, v);
    const front = axisPoint(plan, 1.8, v);
    sum +=
      heightAtCell(l.heights, l.size, back.x, back.y) -
      heightAtCell(l.heights, l.size, front.x, front.y);
  }
  return sum / samples;
}

/**
 * Lom průsmyku (návrh Clauda – premium-landscapes.md, Horské assety průsmyku): stěna `QUARRY`
 * vylomená do svahu kopce nebo masivu (`passHighland`; na straně vsi nejraději, za potokem, jen když
 * na straně vsi není místo) `distanceM` od vsi (nejraději `targetM`),
 * čelem ke vsi, nejraději tam, kde je terén `backCells` za hranou vysoko nad vsí (do `backCapM`).
 * Před stěnou se terén srovná na dno lomu – dno `floorM`, k terénu dozní na `floorFadeM`
 * (`cutQuarry` terén jen snižuje).
 */
export const PASS_QUARRY = {
  /** Paseka před lomem a na suti: od hrany stěny `clearingM` (za ní -6 m), na obě strany `halfM`. */
  clearingM: [-8, 72],
  clearingHalfM: 130,
  distanceM: [550, 1000],
  targetM: 700,
  backCells: 4,
  backCapM: 40,
  /** Na kopcích leží střed a stěna do tolika délky od středu k oběma koncům. */
  endShare: 0.6,
  /** Střed aspoň tolik políček od okraje mapy (stěna s konci se vejde). */
  edgeMinCells: 10,
  floorM: 45,
  floorFadeM: 60,
} as const;

/** Je bod (políčka, zaokrouhlený) v masce? */
function inMask(mask: Uint8Array, size: number, x: number, y: number): boolean {
  const cx = Math.round(x);
  const cy = Math.round(y);
  return cx >= 0 && cy >= 0 && cx < size && cy < size && mask[cy * size + cx] === 1;
}

/**
 * Lom průsmyku – čistá funkce vody, místa vsi, ostrožen a výšek s přesností prohlížeče. Výšky čte
 * jen na hraně stěny a za ní (`u ≤ 0`), kam `cutQuarry` nesahá, a lepší skóre dává jen vyšší
 * terén – lom vylomený do terénu jinde nic nezlepší, takže z hotové krajiny vyjde stejné místo.
 */
export function passQuarryPlan(input: PassAssetInput): AxisPlan | null {
  const Q = QUARRY;
  const P = PASS_QUARRY;
  const { size, heights, villageSite: village } = input;
  // kopce na obou stranách potoka – na straně vsi nejraději (`pickSite`), za potokem jen bez místa
  const area = passHighland(input, { anySide: true });
  const base = heights[village.y * size + village.x]!;
  const end = (P.endShare * Q.halfLengthM) / CELL_SIZE_M;
  // dosah lomu (políčka): dno před stěnou, konce stěny, plošina ostrožny kolem středu
  const cut = (Q.faceM + P.floorM + P.floorFadeM) / CELL_SIZE_M;
  const side = (Q.halfLengthM + Q.endFadeM) / CELL_SIZE_M;
  const reach = PASS_ASSETS.hillCells;
  const toward = (x: number, y: number): { x: number; y: number } => {
    const length = length2(village.x - x, village.y - y);
    return { x: (village.x - x) / length, y: (village.y - y) / length };
  };
  const center = pickSite(input, {
    distanceM: P.distanceM,
    targetM: P.targetM,
    waterMinCells: Q.waterMinCells,
    edgeMinCells: P.edgeMinCells,
    reachCells: (Q.faceM + P.floorM + P.floorFadeM) / CELL_SIZE_M,
    penalty: (x, y) => {
      const t = toward(x, y);
      const back = heightAtCell(heights, size, x - t.x * P.backCells, y - t.y * P.backCells);
      return -Math.min(P.backCapM, back - base) / 20;
    },
    // konce stěny políčko za hranou – zaokrouhlené políčko leží vždy za ní; lom ani dno nesahají
    // na ostrožnu
    fits: (x, y, t) =>
      area[y * size + x] === 1 &&
      [-end, end].every((v) => inMask(area, size, x - t.x + t.y * v, y - t.y - t.x * v)) &&
      input.promontories.every((p) => {
        const plan = axisPlan({ x, y }, village)!;
        const { u, v } = axisCoordinates(plan, p.center.x, p.center.y);
        return u < -reach || u > cut + reach || Math.abs(v) > side + reach;
      }),
  });
  return axisPlan(center, village);
}

/**
 * Lom vylomený do svahu (průsmyk): před hranou stěny se terén sníží na dno lomu – výška stěny pod
 * terénem hrany, nejvýš o výšku stěny; na čele `faceM`, dno `floorM`, k terénu dozní na
 * `floorFadeM`, konce jako u `QUARRY`. Vodu a rovinu vsi nemění.
 */
export function cutQuarry(terrain: Terrain, plan: AxisPlan, random: Random): void {
  const { size, heights, villageSite } = terrain;
  const P = PASS_QUARRY;
  const height = range(random, QUARRY.heightM);
  const half = QUARRY.halfLengthM / CELL_SIZE_M;
  const endFade = QUARRY.endFadeM / CELL_SIZE_M;
  const face = QUARRY.faceM / CELL_SIZE_M;
  const floorEnd = face + P.floorM / CELL_SIZE_M;
  const floorFade = P.floorFadeM / CELL_SIZE_M;
  const waterDistance = distanceToMask(terrain.water, size);
  const original = heights.slice();
  for (let i = 0; i < size * size; i++) {
    if (terrain.water[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const { u, v } = axisCoordinates(plan, x, y);
    if (u <= 0 || u >= floorEnd + floorFade || Math.abs(v) >= half + endFade) continue;
    const front = u < face ? smoothstep(u / face) : 1 - smoothstep((u - floorEnd) / floorFade);
    const drop = height * quarryAlong(v);
    const edge = axisPoint(plan, 0, v);
    const floor = heightAtCell(original, size, edge.x, edge.y) - drop;
    const cut = Math.min(drop, Math.max(0, original[i]! - floor));
    heights[i] = original[i]! - cut * front * reliefKeep(x, y, villageSite, waterDistance[i]!);
  }
}

/** Lom krajiny, která ho má (`hasPremiumAsset`) – podle pravidla místa svého typu; jinak null. */
export function quarryPlanOf(l: Landscape): AxisPlan | null {
  if (!hasPremiumAsset(l, 'quarry')) return null;
  return l.premium === 'mountain-pass'
    ? passDepositsOf(l).quarry
    : quarryPlan(planInputOf(l), promontoriesOf(l));
}

/** Prvek lomu: pás stěny od hrany k úpatí se sutí (obrys); stěna nižší než `minWallM` = null. */
export function quarrySite(l: Landscape, plan: AxisPlan | null): PremiumSite | null {
  if (!plan || quarryWallHeight(l, plan) < QUARRY.minWallM) return null;
  const half = QUARRY.halfLengthM / CELL_SIZE_M;
  const strip = QUARRY.stripM.map((m) => m / CELL_SIZE_M) as [number, number];
  const [x, z] = axisWorld(l, plan, 0, 0);
  return { kind: 'quarry', x, z, outline: axisRect(l, plan, strip, [-half, half]) };
}

const buildingStone = {
  terrain(terrain: Terrain, ctx: PremiumPassContext): Terrain {
    const plan = quarryPlan(planInputOfTerrain(terrain), terrain.promontories ?? []);
    if (plan) sculptQuarry(terrain, plan, createRandom(deriveSeed(ctx.seed, 'quarry')));
    return terrain;
  },
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    const site = quarrySite(
      landscape,
      quarryPlan(planInputOf(landscape), promontoriesOf(landscape)),
    );
    return site ? [site] : null;
  },
} satisfies PremiumPass;

// ── Hluboká ložiska zlata ────────────────────────────────────────────────────────────────────

/**
 * Ložisko zlata po vzoru 0 A.D. (Martin 28. 11. 2026, míry návrh Clauda): shluk zlatých výchozů
 * na volném, mírně kamenitém místě `distanceM` od vsi (nejraději `targetM`) na rovině nebo
 * mírném svahu – terén se nemění, místo se vybírá podle sklonu (`maxSlope` přes ± `slopeSpanM`)
 * a kopce (střed nejvýš `maxHillM` nad terénem `hillRingM` kolem). Uprostřed velký výchoz, kolem
 * menší výchozy a zlaté kameny, po paseče obyčejné kameny (vrstva překážek). Les drží odstup –
 * paseka `clearingM`, stromy a keře do `treeFreeM` – a půda je mělká a kamenitá (úrodnost).
 */
export const GOLD_DEPOSIT = {
  distanceM: [600, 1000],
  targetM: 800,
  waterMinCells: 6,
  edgeMinCells: 10,
  slopeSpanM: 45,
  hillRingM: 60,
  /** Kontrola typu: sklon přes shluk nejvýš, střed nejvýš tolik m nad terénem kolem. */
  maxSlope: 0.1,
  maxHillM: 3,
  /** Shluk – obrys prvku je kruh o poloměru (m). */
  clusterM: 24,
  /** Velký výchoz uprostřed (měřítko modelu). */
  mainScale: [2.3, 2.7],
  /** Menší výchozy kolem (počet a vzdálenost od středu, m). */
  smallOutcrops: 6,
  smallOutcropM: [11, 17],
  /** Zlaté kameny a balvany (počet a vzdálenost od středu, m). */
  goldStones: 5,
  goldStoneM: [15, 22],
  /** Obyčejné kameny po paseče – mírně kamenité místo (počet a vzdálenost od středu, m). */
  fieldStones: 10,
  fieldStoneM: [26, 48],
  /** Paseka: les ustoupí louce do tolika m od středu, stromy a keře nestojí do tolika m. */
  clearingM: 65,
  treeFreeM: 55,
  /** Mělká půda: úrodnost nejvýš `shallowFertility` do `shallowM[0]`, do `shallowM[1]` původní. */
  shallowFertility: 15,
  shallowM: [30, 60],
} as const;

/** Vstup plánu ložiska: voda, místo vsi a výšky s přesností prohlížeče (`transferHeights`). */
export interface GoldPlanInput extends PlanInput {
  readonly heights: Float32Array;
}

/** Vstup plánu z hotové krajiny – krajina s přesností prohlížeče (`transferPrecision`). */
export function goldPlanInputOf(l: Landscape): GoldPlanInput {
  return { ...planInputOf(l), heights: l.heights };
}

/** Vstup plánu z terénu při generování – výšky zaokrouhlené jako v hotové krajině. */
function goldPlanInputOfTerrain(terrain: Terrain): GoldPlanInput {
  return { ...planInputOfTerrain(terrain), heights: transferHeights(terrain.heights) };
}

/** Body kolem středu ve vzdálenosti 1 (osm směrů po 45°). */
const RING: readonly (readonly [number, number])[] = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
];

/** Sklon terénu přes shluk (poměr) a převýšení středu nad terénem kolem (m) v políčku. */
export function goldGround(
  heights: Float32Array,
  size: number,
  x: number,
  y: number,
): { slope: number; hillM: number } {
  const G = GOLD_DEPOSIT;
  const h = (px: number, py: number): number => heightAtCell(heights, size, px, py);
  const span = G.slopeSpanM / CELL_SIZE_M;
  const gx = (h(x + span, y) - h(x - span, y)) / (2 * G.slopeSpanM);
  const gy = (h(x, y + span) - h(x, y - span)) / (2 * G.slopeSpanM);
  const ring = G.hillRingM / CELL_SIZE_M;
  let around = 0;
  for (const [dx, dy] of RING) around += h(x + dx * ring, y + dy * ring);
  return { slope: length2(gx, gy), hillM: h(x, y) - around / RING.length };
}

/**
 * Střed ložiska (políčko) – čistá funkce vody, místa vsi a výšek. Jen místa se sklonem a kopcem
 * v mezích; z nich nejraději rovné blízko `targetM` (sklon 2 % ≈ 45 m od `targetM`).
 */
export function goldPlan(input: GoldPlanInput): { x: number; y: number } | null {
  const G = GOLD_DEPOSIT;
  return pickSite(input, {
    distanceM: G.distanceM,
    targetM: G.targetM,
    waterMinCells: G.waterMinCells,
    edgeMinCells: G.edgeMinCells,
    reachCells: G.clearingM / CELL_SIZE_M,
    penalty: (x, y) => {
      const { slope, hillM } = goldGround(input.heights, input.size, x, y);
      return slope * 15 + Math.abs(hillM) * 0.2;
    },
    fits: (x, y) => {
      const { slope, hillM } = goldGround(input.heights, input.size, x, y);
      return slope <= G.maxSlope && hillM <= G.maxHillM;
    },
  });
}

/**
 * Malé ložisko zlata průsmyku (návrh Clauda – premium-landscapes.md, Horské assety průsmyku): na
 * paseče na svahu masivu (`passHighland` – za potokem jen bez místa na straně vsi, sklon nejvýš
 * `maxSlope`) `distanceM` od vsi (nejraději
 * `targetM`), dál od vsi než lom aspoň o `beyondQuarryM` a od lomu aspoň `quarryClearM`; třetina
 * výchozů, zlatých a obyčejných kamenů `GOLD_DEPOSIT` (velikost assetu – `PROVISIONAL_ASSETS`), paseka a mělká půda stejné.
 */
export const PASS_GOLD = {
  distanceM: [700, 1400],
  targetM: 950,
  maxSlope: 0.3,
  beyondQuarryM: 100,
  quarryClearM: 260,
  /** Dál od toku (políčka) – paseka nad údolím, kudy vede stezka. */
  waterMinCells: 14,
} as const;

/** Ložisko zlata průsmyku – čistá funkce vody, místa vsi, ostrožen, výšek a lomu. */
export function passGoldPlan(
  input: PassAssetInput,
  quarry: AxisPlan | null,
): { x: number; y: number } | null {
  if (!quarry) return null;
  const P = PASS_GOLD;
  const { size, villageSite: village } = input;
  const area = passHighland(input, { anySide: true });
  const quarryM = length2(quarry.x - village.x, quarry.y - village.y) * CELL_SIZE_M;
  return pickSite(input, {
    distanceM: [Math.max(P.distanceM[0], quarryM + P.beyondQuarryM), P.distanceM[1]],
    targetM: P.targetM,
    waterMinCells: P.waterMinCells,
    edgeMinCells: GOLD_DEPOSIT.edgeMinCells,
    reachCells: GOLD_DEPOSIT.clearingM / CELL_SIZE_M,
    penalty: (x, y) => goldGround(input.heights, size, x, y).slope * 5,
    fits: (x, y) =>
      area[y * size + x] === 1 &&
      length2(x - quarry.x, y - quarry.y) * CELL_SIZE_M >= P.quarryClearM &&
      goldGround(input.heights, size, x, y).slope <= P.maxSlope,
  });
}

/** Ložisko zlata: střed (políčko) a podíl výchozů a kamenů `GOLD_DEPOSIT` (1 = celé). */
export interface GoldDeposit {
  readonly x: number;
  readonly y: number;
  readonly share: number;
}

/** Ložisko zlata krajiny, která ho má (`hasPremiumAsset`) – podle pravidla místa typu; jinak null. */
export function goldDepositOf(l: Landscape): GoldDeposit | null {
  const share = premiumAssetSize(l, 'gold');
  if (share === null) return null;
  const center =
    l.premium === 'mountain-pass' ? passDepositsOf(l).gold : goldPlan(goldPlanInputOf(l));
  return center ? { ...center, share } : null;
}

/** Obrys kruhu ve světě (16 vrcholů). */
function circleOutline(x: number, z: number, radius: number): WorldPoint[] {
  const STEPS = 16;
  return Array.from({ length: STEPS }, (_, k): WorldPoint => {
    const angle = (2 * Math.PI * k) / STEPS;
    return [x + detCos(angle) * radius, z + detSin(angle) * radius];
  });
}

/** Prvek naleziště: shluk zlatých výchozů (obrys kruh `clusterM` kolem středu). */
export function goldDepositSite(
  l: Landscape,
  center: { x: number; y: number } | null,
): PremiumSite | null {
  if (!center) return null;
  const [x, z] = cellPointWorld(l, center.x, center.y);
  return { kind: 'deposit', x, z, outline: circleOutline(x, z, GOLD_DEPOSIT.clusterM) };
}

/** Prvek naleziště typu Hluboká ložiska zlata. */
export function deepGoldSites(l: Landscape): PremiumSite[] | null {
  const site = goldDepositSite(l, goldPlan(goldPlanInputOf(l)));
  return site ? [site] : null;
}

/** Políčka do `radiusM` od středu ložiska a jejich vzdálenost (m). */
function forCellsAround(
  size: number,
  center: { x: number; y: number },
  radiusM: number,
  visit: (i: number, distanceM: number) => void,
): void {
  const reach = Math.ceil(radiusM / CELL_SIZE_M);
  for (let y = Math.max(0, center.y - reach); y <= Math.min(size - 1, center.y + reach); y++) {
    for (let x = Math.max(0, center.x - reach); x <= Math.min(size - 1, center.x + reach); x++) {
      const d = length2(x - center.x, y - center.y) * CELL_SIZE_M;
      if (d <= radiusM) visit(y * size + x, d);
    }
  }
}

/**
 * Paseka (návrh Clauda – premium-landscapes.md, Horské assety průsmyku): místo, kde les ustoupí –
 * kruh kolem středu (`radiusM` povrch louka, `treeM` stromy a keře nestojí; políčka) nebo
 * obdélník podél osy lomu (`uM` od hrany stěny, `halfM` na obě strany od osy). Sdílí ji ložisko
 * zlata, rudiště a lom průsmyku; povrch (`clearForest`) i vrstvu překážek (`inClearingWorld`)
 * počítá server i prohlížeč ze stejných čísel.
 */
export type Clearing =
  | {
      readonly kind: 'circle';
      readonly x: number;
      readonly y: number;
      readonly radiusM: number;
      readonly treeM: number;
    }
  | {
      readonly kind: 'rect';
      readonly plan: AxisPlan;
      readonly uM: readonly [number, number];
      readonly halfM: number;
    };

/** Les na všech políčkách pasek ustoupí louce (povrch bez lesa a vody se nemění). */
export function clearForest(
  surface: Uint8Array,
  size: number,
  clearings: readonly Clearing[],
): Uint8Array {
  if (clearings.length === 0) return surface;
  const out = surface.slice();
  const clear = (i: number): void => {
    if (out[i] === FOREST) out[i] = MEADOW;
  };
  for (const c of clearings) {
    if (c.kind === 'circle') {
      forCellsAround(size, c, c.radiusM, clear);
      continue;
    }
    const [u0, u1] = c.uM.map((m) => m / CELL_SIZE_M) as [number, number];
    const half = c.halfM / CELL_SIZE_M;
    for (let i = 0; i < size * size; i++) {
      const { u, v } = axisCoordinates(c.plan, i % size, Math.floor(i / size));
      if (u >= u0 && u <= u1 && Math.abs(v) <= half) clear(i);
    }
  }
  return out;
}

/** Stojí bod ve světě (`x`, `z`) na paseče, kde stromy a keře nestojí? */
export function inClearingWorld(l: Landscape, c: Clearing, x: number, z: number): boolean {
  if (c.kind === 'circle') {
    const [cx, cz] = cellPointWorld(l, c.x, c.y);
    return length2(x - cx, z - cz) <= c.treeM;
  }
  const { u, v } = axisCoordinatesOfWorld(l, c.plan, x, z);
  const [u0, u1] = c.uM.map((m) => m / CELL_SIZE_M) as [number, number];
  return u >= u0 && u <= u1 && Math.abs(v) <= c.halfM / CELL_SIZE_M;
}

/** Paseka ložiska: les do `clearingM` od středu ustoupí louce. */
export function clearGoldDeposit(
  surface: Uint8Array,
  size: number,
  center: { x: number; y: number } | null,
): Uint8Array {
  if (!center) return surface;
  const G = GOLD_DEPOSIT;
  const circle: Clearing = { kind: 'circle', ...center, radiusM: G.clearingM, treeM: G.treeFreeM };
  return clearForest(surface, size, [circle]);
}

/** Mělká kamenitá půda: úrodnost kolem shluku nejvýš `shallowFertility`, k okraji původní. */
export function shallowGoldSoil(
  fertility: Uint8Array,
  surface: Uint8Array,
  size: number,
  center: { x: number; y: number } | null,
): Uint8Array {
  if (!center) return fertility;
  const G = GOLD_DEPOSIT;
  const out = fertility.slice();
  forCellsAround(size, center, G.shallowM[1], (i, d) => {
    if (surface[i] === WATER) return;
    const t = smoothstep((d - G.shallowM[0]) / (G.shallowM[1] - G.shallowM[0]));
    const cap = G.shallowFertility + (out[i]! - G.shallowFertility) * t;
    if (out[i]! > cap) out[i] = Math.round(cap);
  });
  return out;
}

const deepGold = {
  vegetation(surface: Uint8Array, terrain: Terrain): Uint8Array {
    return clearGoldDeposit(surface, terrain.size, goldPlan(goldPlanInputOfTerrain(terrain)));
  },
  fertility(fertility: Uint8Array, terrain: Terrain, surface: Uint8Array): Uint8Array {
    const center = goldPlan(goldPlanInputOfTerrain(terrain));
    return shallowGoldSoil(fertility, surface, terrain.size, center);
  },
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    return deepGoldSites(landscape);
  },
} satisfies PremiumPass;

// ── Rudiště a hliniště u potoka ──────────────────────────────────────────────────────────────

/** Místo na břehu potoka (rudiště, hliniště) – podmínky a obrys. */
interface BankRule {
  readonly distanceM: readonly [number, number];
  readonly targetM: number;
  /** Střed místa tolik m od okraje vody. */
  readonly bankM: number;
  readonly maxSlope: number;
  readonly edgeM: number;
  /** Obrys – elipsa podél toku. */
  readonly halfLengthM: number;
  readonly halfWidthM: number;
  /** Kontrola typu: celé místo (obrys) nejvýš tolik m od vsi. */
  readonly maxDistanceM: number;
}

/**
 * Bohatá železná ruda (návrh Clauda): rudiště (bažinná ruda – limonit s krevelem) na mokré rovné
 * louce u potoka `distanceM` od vsi (nejraději `targetM`) na straně vsi – kovář sem chodí kopat
 * (smith-supply.ts, úloha účinků). Nejraději u klidné vody.
 */
const IRON_ORE = {
  distanceM: [200, 480],
  targetM: 320,
  bankM: 9,
  maxSlope: 0.05,
  edgeM: 60,
  halfLengthM: 18,
  halfWidthM: 10,
  /** Kontrola typu: celé rudiště nejvýš tolik m od vsi. */
  maxDistanceM: 500,
} as const;

/**
 * Dobrá keramická hlína (návrh Clauda): hliniště u potoka `distanceM` od vsi na straně vsi –
 * jemná povodňová hlína na vnitřní straně oblouku, kde proud slábne (nejraději).
 */
const FINE_CLAY = {
  distanceM: [200, 480],
  targetM: 360,
  bankM: 6,
  maxSlope: 0.06,
  edgeM: 60,
  halfLengthM: 20,
  halfWidthM: 8,
  /** Kontrola typu: celé hliniště nejvýš tolik m od vsi. */
  maxDistanceM: 500,
} as const;

/** Rezerva (m) mezi nejvzdálenějším bodem obrysu místa a `maxDistanceM` – zaokrouhlení. */
const BANK_DISTANCE_SLACK_M = 0.01;

/**
 * Místo na louce u potoka na straně vsi: po stanicích osy po 15 m na obou březích; skóre podle
 * vzdálenosti od `targetM`, sklonu a `prefer` (menší = lepší). Obrys elipsa podél toku.
 */
function bankSite(
  l: Landscape,
  rule: BankRule,
  kind: 'iron-ore' | 'clay',
  prefer: (sample: { innerBend: number; speed: number }) => number,
): PremiumSite | null {
  const stream = streamCenterline(l);
  const relief = buildRelief(l);
  const village = tileCenterWorld(l, l.villageSite.x, l.villageSite.y);
  const water = planInputOf(l).water;
  const side = landRegion(water, l.size, l.villageSite);
  const halfMap = (l.size * l.cellSizeM) / 2 - rule.edgeM;
  let best: { x: number; z: number; tx: number; tz: number; score: number } | null = null;
  for (const station of streamStations(stream, 15)) {
    for (const s of [1, -1] as const) {
      const here = stream.nearest(station.x + station.nx * s, station.z + station.nz * s);
      if (!Number.isFinite(here.distance)) continue;
      const reach = here.halfWidth + rule.bankM;
      const x = station.x + station.nx * s * reach;
      const z = station.z + station.nz * s * reach;
      if (Math.abs(x) > halfMap || Math.abs(z) > halfMap) continue;
      const d = length2(x - village.x, z - village.z);
      if (d < rule.distanceM[0] || d > rule.distanceM[1]) continue;
      // obrys sahá nejvýš o půl délky dál než střed – celé místo do `maxDistanceM` (s rezervou
      // na zaokrouhlení vrcholů obrysu)
      if (d + rule.halfLengthM > rule.maxDistanceM - BANK_DISTANCE_SLACK_M) continue;
      const tile = tileOfWorldPoint(l, x, z);
      if (!tile) continue;
      const i = tile.y * l.size + tile.x;
      if (l.surface[i] !== MEADOW || !side[i]) continue;
      const at = stream.nearest(x, z);
      if (at.bankDistance > rule.bankM + 1 || at.bankDistance < rule.bankM - 1) continue;
      const slope = relief.slopeAt(x, z);
      if (slope > rule.maxSlope) continue;
      const score = Math.abs(d - rule.targetM) / 250 + slope * 10 + prefer(at);
      if (!best || score < best.score) {
        best = { x, z, tx: -station.nz * s, tz: station.nx * s, score };
      }
    }
  }
  if (!best) return null;
  const outline = ellipseOutline(
    best.x,
    best.z,
    best.tx,
    best.tz,
    rule.halfLengthM,
    rule.halfWidthM,
  );
  return { kind, x: best.x, z: best.z, outline };
}

/** Rudiště s bohatou rudou u potoka. */
export function ironOreSite(l: Landscape): PremiumSite | null {
  return bankSite(l, IRON_ORE, 'iron-ore', (at) => at.speed);
}

/** Hliniště s dobrou hlínou u potoka. */
export function fineClaySite(l: Landscape): PremiumSite | null {
  return bankSite(l, FINE_CLAY, 'clay', (at) => at.speed - 0.5 * at.innerBend);
}

/**
 * Rudiště průsmyku (návrh Clauda – premium-landscapes.md, Horské assety průsmyku): výchoz horní
 * rudy na svahu kopce (`passHighland`, sklon `slope`) co nejblíž vsi (`distanceM`, nejraději
 * `targetM`), aspoň `clearM` od lomu a ložiska zlata; velikost jako `IRON_ORE` (elipsa podél
 * vrstevnice). Terén nemění.
 */
export const PASS_IRON_ORE = {
  distanceM: [450, 850],
  targetM: 450,
  slope: [0.05, 0.4],
  slopeSpanCells: 2,
  clearM: 160,
  /** Paseka kolem rudiště: les ustoupí louce do `clearingM` od středu, stromy a keře do `treeM`. */
  clearingM: 50,
  treeM: 42,
} as const;

/** Spád terénu v políčku (m na m) přes ± `span` políček. */
function gradientAt(
  heights: Float32Array,
  size: number,
  x: number,
  y: number,
  span: number,
): { x: number; y: number } {
  const h = (px: number, py: number): number => heightAtCell(heights, size, px, py);
  const run = 2 * span * CELL_SIZE_M;
  return { x: (h(x + span, y) - h(x - span, y)) / run, y: (h(x, y + span) - h(x, y - span)) / run };
}

/**
 * Rudiště průsmyku (políčko) – čistá funkce vody, místa vsi, ostrožen, výšek, lomu a zlata; stezku
 * nezná (paseka rudiště mění povrch při generování terénu, kdy stezka ještě není) – kdyby vedla
 * přes rudiště, kontrola assetů (`onRoute`) pokus odmítne.
 */
function passIronOrePlan(
  input: PassAssetInput,
  avoid: readonly { x: number; y: number }[],
): { x: number; y: number } | null {
  const P = PASS_IRON_ORE;
  const { size, heights } = input;
  const area = passHighland(input);
  const clear = P.clearM / CELL_SIZE_M;
  return pickSite(input, {
    distanceM: P.distanceM,
    targetM: P.targetM,
    waterMinCells: PASS_ASSETS.waterCells,
    edgeMinCells: 4,
    reachCells: IRON_ORE.halfLengthM / CELL_SIZE_M,
    fits: (x, y) => {
      if (area[y * size + x] !== 1) return false;
      if (avoid.some((a) => length2(x - a.x, y - a.y) < clear)) return false;
      const g = gradientAt(heights, size, x, y, P.slopeSpanCells);
      const slope = length2(g.x, g.y);
      return slope >= P.slope[0] && slope <= P.slope[1];
    },
  });
}

/** Prvek rudiště průsmyku: elipsa `IRON_ORE` podél vrstevnice. */
export function passIronOreSite(
  l: Landscape,
  center: { x: number; y: number } | null,
): PremiumSite | null {
  if (!center) return null;
  const g = gradientAt(l.heights, l.size, center.x, center.y, PASS_IRON_ORE.slopeSpanCells);
  const length = length2(g.x, g.y);
  const [x, z] = cellPointWorld(l, center.x, center.y);
  const outline = ellipseOutline(
    x,
    z,
    -g.y / length,
    g.x / length,
    IRON_ORE.halfLengthM,
    IRON_ORE.halfWidthM,
  );
  return { kind: 'iron-ore', x, z, outline, outcrop: true };
}

/** Naleziště průsmyku, která mění vrstvy (lom, ložisko zlata, rudiště – políčka). */
export interface PassDeposits {
  readonly quarry: AxisPlan | null;
  readonly gold: { x: number; y: number } | null;
  readonly ore: { x: number; y: number } | null;
}

/** Naleziště průsmyku ze vstupu (voda, ves, výšky, ostrožny) – čistá funkce vstupu. */
function passDepositsOfInput(input: PassAssetInput): PassDeposits {
  const quarry = passQuarryPlan(input);
  const gold = passGoldPlan(input, quarry);
  const ore = quarry && gold ? passIronOrePlan(input, [quarry, gold]) : null;
  return { quarry, gold, ore };
}

/** Naleziště průsmyku z terénu při generování (výšky jako v hotové krajině). */
export function passDepositsOfTerrain(terrain: Terrain): PassDeposits {
  return passDepositsOfInput(passAssetInputOfTerrain(terrain));
}

const passDepositsCache = new WeakMap<Landscape, PassDeposits>();

/** Naleziště průsmyku z hotové krajiny (s přesností prohlížeče). */
export function passDepositsOf(l: Landscape): PassDeposits {
  const cached = passDepositsCache.get(l);
  if (cached) return cached;
  const deposits = passDepositsOfInput(passAssetInputOf(l));
  passDepositsCache.set(l, deposits);
  return deposits;
}

/** Paseka kolem rudiště průsmyku (kruh). */
export function passOreClearing(ore: { x: number; y: number }): Clearing {
  const P = PASS_IRON_ORE;
  return { kind: 'circle', ...ore, radiusM: P.clearingM, treeM: P.treeM };
}

/** Paseka před lomem průsmyku a na suti (obdélník podél stěny). */
export function passQuarryClearing(quarry: AxisPlan): Clearing {
  const Q = PASS_QUARRY;
  return { kind: 'rect', plan: quarry, uM: Q.clearingM, halfM: Q.clearingHalfM };
}

/**
 * Paseky rudiště a lomu krajiny průsmyku (ložisko zlata má vlastní – `clearGoldDeposit`) – jen
 * assetů, které krajina má; jiná krajina je nemá.
 */
export function passClearingsOf(l: Landscape): Clearing[] {
  if (l.premium !== 'mountain-pass') return [];
  const { ore, quarry } = passDepositsOf(l);
  const clearings: Clearing[] = [];
  if (ore && hasPremiumAsset(l, 'iron-ore')) clearings.push(passOreClearing(ore));
  if (quarry && hasPremiumAsset(l, 'quarry')) clearings.push(passQuarryClearing(quarry));
  return clearings;
}

const ironOre = {
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    const site = ironOreSite(landscape);
    return site ? [site] : null;
  },
} satisfies PremiumPass;

const fineClay = {
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    const site = fineClaySite(landscape);
    return site ? [site] : null;
  },
} satisfies PremiumPass;

/**
 * Pravidla míst assetů nalezišť – dřívější typy Stavební kámen, Hluboká ložiska zlata, Bohatá
 * železná ruda a Dobrá keramická hlína (registr `assetPassOf` v `asset-passes.ts`).
 */
export const DEPOSIT_ASSET_PASSES = {
  quarry: buildingStone,
  gold: deepGold,
  'iron-ore': ironOre,
  clay: fineClay,
};
