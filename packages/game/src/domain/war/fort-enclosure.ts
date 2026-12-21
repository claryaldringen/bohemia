import type { Landscape } from '../landscape';
import { fortOutlineOf } from '../village/fortification/convert';
import type { Fortification } from '../village/fortification/types';
import { FORTIFICATIONS } from '../village/rules/rules-fortifications';
import type { Bridge, VillageState } from '../village/types';
import { bridgeCells, marchBridgesOf, type MarchGeometry, type Pos } from './march-grid';
import {
  BASE_AXIS,
  BASE_STEEP,
  BASE_WATER,
  marchTerrain,
  supercover,
  type MarchTerrain,
} from './march-terrain';

// Uzávěra opevnění opřeného o terén (fortifications.md – Opevnění opřené o terén, Návrh hradby
// přes šíji): uvnitř je všechno, odkud se nedá dojít na okraj mapy jinudy než přes hradbu. Počítá
// se z terénu mřížky pochodu (`marchTerrain`) – překážka je sráz a hluboká voda; brod, most a osa
// cesty přes vodu (lávka, hať) pouštějí. Hradby vsi se berou celou čarou bez ohledu na stav úseků
// a bran – nedostavěný či prolomený úsek je mezera stejně jako u obvodu (`fortGaps`), ne změna
// toho, co je uvnitř. Hustý les, stavby a balvany překážka nejsou (les se dá vykácet). Počítá
// server i prohlížeč – jen det-math.

/** Průchody přes vodu a sráz: stojící mosty a osy cest (lávka, hať, brod na cestě). */
export interface EnclosurePassages {
  bridges: readonly Pick<Bridge, 'ends'>[];
  roads: readonly (readonly Pos[])[];
}

/** Uzávěra opevnění jedné vsi na mřížce pochodu. */
export interface FortEnclosure {
  geo: MarchGeometry;
  /** Číslo uzavřené oblasti buňky (od 0), −1 = venku nebo překážka. */
  region: Int32Array;
  /** Plocha oblastí (m²) – průchozí zem bez vody, srázu a čar hradeb. */
  regionAreaM2: number[];
  /** Oblasti, které uzavírá otevřená hradba `i` (leží u její čáry); uzavřený obvod prázdné. */
  fortRegions: number[][];
  /**
   * Opření konců otevřené hradby `i` o sráz či vodu na dosah (`sealedEnd`): bod, kam se začátek
   * a konec čáry prodlouží; null = konec se neopírá (i u obvodu). V boji je to stěna
   * (`battle.ts` – `wallsOf`), v mřížce pochodu `MARCH_WALL`.
   */
  seals: { start: Pos | null; end: Pos | null }[];
  /**
   * Odkud vyplnění od okraje mapy do buňky přišlo (index buňky), −1 = okraj mapy, −2 =
   * nedosažená. Z toho cesta ven (`leakPath`).
   */
  from: Int32Array;
}

const BARRIER = 1;
const WALL = 2;

/** Průchody vsi v den `day` – stojící mosty a pevné cesty. */
export function enclosurePassages(
  village: Pick<VillageState, 'bridges' | 'roads'>,
  day: number,
): EnclosurePassages {
  return {
    bridges: marchBridgesOf(village, day),
    roads: (village.roads?.roads ?? []).map((road) => road.points),
  };
}

function cellAt(geo: MarchGeometry, p: Pos): number {
  const i = Math.round((p.x - geo.originX) / geo.cellM);
  const j = Math.round((p.z - geo.originZ) / geo.cellM);
  if (i < 0 || j < 0 || i >= geo.width || j >= geo.height) return -1;
  return j * geo.width + i;
}

/** Lomené čáry hradeb (m) – otevřená čára bez uzavírací úsečky, obvod dokola. */
function fortLines(l: Landscape, forts: readonly Fortification[]): Pos[][] {
  return forts.map((fort) => {
    const outline = fortOutlineOf(l, fort);
    if (!outline) return [];
    const line = outline.polyline.map((p) => ({ x: p[0], z: p[1] }));
    if (!outline.open && line.length > 0) line.push(line[0]!);
    return line;
  });
}

/** Čára hradby pro uzávěru: lomená čára (m) a jestli je to otevřená hradba. */
export interface EnclosureLine {
  open: boolean;
  line: readonly Pos[];
}

/**
 * Uzávěra opevnění `forts` na krajině `l` s průchody `passages` (`terrainEnclosure` nad terénem
 * pochodu krajiny).
 */
export function fortEnclosure(
  l: Landscape,
  forts: readonly Fortification[],
  passages: EnclosurePassages = { bridges: [], roads: [] },
): FortEnclosure {
  const lines = fortLines(l, forts).map((line, f) => ({ open: forts[f]!.open === true, line }));
  return terrainEnclosure(marchTerrain(l), lines, passages);
}

/** Kolik naposledy použitých uzávěr drží paměť na jedno pole opevnění (dny, mosty a cesty). */
const MEMO_DAYS = 4;
const villageMemo = new WeakMap<
  Landscape,
  WeakMap<
    readonly Fortification[],
    { day: number; bridges: unknown; roads: unknown; enclosure: FortEnclosure }[]
  >
>();

/**
 * Uzávěra opevnění vsi v den `day` (pořadí hradeb jako `village.fortifications`); null, když ves
 * nemá žádnou otevřenou hradbu – pro vsi jen s obvody se nic nepočítá. Z paměti podle identity
 * krajiny a pole opevnění, dne a identity mostů a cest (stav vsi je neměnný – tentýž objekt a den
 * = tatáž uzávěra); pole drží slabě, na jedno nejvýš `MEMO_DAYS` naposledy použitých.
 */
export function villageEnclosure(
  landscape: Landscape,
  village: Pick<VillageState, 'fortifications' | 'bridges' | 'roads'>,
  day: number,
): FortEnclosure | null {
  const forts = village.fortifications;
  if (!forts || !forts.some((f) => f.open === true)) return null;
  let byForts = villageMemo.get(landscape);
  if (!byForts) {
    byForts = new WeakMap();
    villageMemo.set(landscape, byForts);
  }
  let known = byForts.get(forts);
  if (!known) {
    known = [];
    byForts.set(forts, known);
  }
  const at = known.findIndex(
    (k) => k.day === day && k.bridges === village.bridges && k.roads === village.roads,
  );
  if (at >= 0) {
    const [hit] = known.splice(at, 1);
    known.unshift(hit!);
    return hit!.enclosure;
  }
  const enclosure = fortEnclosure(landscape, forts, enclosurePassages(village, day));
  known.unshift({ day, bridges: village.bridges, roads: village.roads, enclosure });
  if (known.length > MEMO_DAYS) known.pop();
  return enclosure;
}

/**
 * Překážky uzávěry na terénu `t` (1 = překážka): sráz a hluboká voda mimo osu cesty; mosty a
 * cesty `passages` pouštějí.
 */
export function terrainBarrier(
  t: Pick<MarchTerrain, keyof MarchGeometry | 'base'>,
  passages: EnclosurePassages,
): Uint8Array {
  const all = t.width * t.height;
  const block = new Uint8Array(all);
  for (let c = 0; c < all; c++) {
    const b = t.base[c]!;
    if ((b & (BASE_WATER | BASE_STEEP)) !== 0 && (b & BASE_AXIS) === 0) block[c] = BARRIER;
  }
  const open = (c: number): void => {
    block[c] = 0;
  };
  for (const bridge of passages.bridges) bridgeCells(t, bridge.ends, open);
  for (const road of passages.roads) {
    for (let k = 0; k + 1 < road.length; k++) supercover(t, road[k]!, road[k + 1]!, open);
  }
  return block;
}

/**
 * Opření konců otevřené čáry `line` o sráz či vodu na dosah (`sealedEnd`) – úsečky konec čáry →
 * bod opření (žádná až dvě). Stejný výpočet jako v uzávěře: mřížka pochodu z nich dělá stěnu
 * (`march-grid.ts`), ať vojsko neprojde škvírou, kterou uzávěra má za zavřenou.
 */
export function openEndSeals(
  t: Pick<MarchTerrain, keyof MarchGeometry | 'base'>,
  line: readonly Pos[],
  passages: EnclosurePassages,
): [Pos, Pos][] {
  if (line.length < 2) return [];
  const block = terrainBarrier(t, passages);
  const out: [Pos, Pos][] = [];
  const ends: [Pos, Pos][] = [
    [line[0]!, line[1]!],
    [line[line.length - 1]!, line[line.length - 2]!],
  ];
  for (const [end, inner] of ends) {
    for (const p of sealedEnd(t, block, end, inner)) out.push([end, p]);
  }
  return out;
}

/**
 * Uzávěra čar `lines` na terénu `t`: vyplnění od okraje mapy po stranách buněk (úhlopříčně se mezi
 * dvěma překážkami neprojde – jako pochod) přes všechno kromě srázu, hluboké vody a čar hradeb;
 * kam nedošlo, je uvnitř.
 */
export function terrainEnclosure(
  t: Pick<MarchTerrain, keyof MarchGeometry | 'base'>,
  lines: readonly EnclosureLine[],
  passages: EnclosurePassages = { bridges: [], roads: [] },
): FortEnclosure {
  const { width: w, height: h } = t;
  const all = w * h;
  const block = terrainBarrier(t, passages);
  // čáry hradeb až po průchodech – cesta bránou hradbu neotevírá (brána se zavírá)
  // (konce otevřené čáry se napřed opřou o sráz či vodu na dosah – `sealedEnd`)
  const seals = lines.map(({ open: isOpen, line }) =>
    isOpen && line.length >= 2
      ? {
          start: sealedEnd(t, block, line[0]!, line[1]!)[0] ?? null,
          end: sealedEnd(t, block, line[line.length - 1]!, line[line.length - 2]!)[0] ?? null,
        }
      : { start: null, end: null },
  );
  const sealed = lines.map(({ line }, f) => {
    const { start, end } = seals[f]!;
    return start || end ? [...(start ? [start] : []), ...line, ...(end ? [end] : [])] : line;
  });
  const wallCells: number[][] = sealed.map((line) => {
    const cells: number[] = [];
    for (let k = 0; k + 1 < line.length; k++) {
      supercover(t, line[k]!, line[k + 1]!, (c) => {
        if (block[c] !== WALL) cells.push(c);
        block[c] = WALL;
      });
    }
    return cells;
  });
  // vyplnění od okraje
  const from = new Int32Array(all).fill(-2);
  const queue = new Int32Array(all);
  let head = 0;
  let tail = 0;
  const push = (c: number, parent: number): void => {
    if (block[c] !== 0 || from[c] !== -2) return;
    from[c] = parent;
    queue[tail++] = c;
  };
  for (let i = 0; i < w; i++) {
    push(i, -1);
    push((h - 1) * w + i, -1);
  }
  for (let j = 0; j < h; j++) {
    push(j * w, -1);
    push(j * w + w - 1, -1);
  }
  const spread = (visit: (c: number, parent: number) => void): void => {
    while (head < tail) {
      const c = queue[head++]!;
      const i = c % w;
      if (i > 0) visit(c - 1, c);
      if (i < w - 1) visit(c + 1, c);
      if (c >= w) visit(c - w, c);
      if (c < all - w) visit(c + w, c);
    }
  };
  spread(push);
  // uzavřené oblasti
  const region = new Int32Array(all).fill(-1);
  const regionAreaM2: number[] = [];
  const cellM2 = t.cellM * t.cellM;
  for (let start = 0; start < all; start++) {
    if (block[start] !== 0 || from[start] !== -2 || region[start] !== -1) continue;
    const id = regionAreaM2.length;
    let cells = 0;
    head = 0;
    tail = 0;
    const mark = (c: number): void => {
      if (block[c] !== 0 || from[c] !== -2 || region[c] !== -1) return;
      region[c] = id;
      cells++;
      queue[tail++] = c;
    };
    mark(start);
    spread(mark);
    regionAreaM2.push(cells * cellM2);
  }
  const fortRegions = lines.map((fort, f) => {
    if (!fort.open) return [];
    const ids = new Set<number>();
    for (const c of wallCells[f]!) {
      const i = c % w;
      for (const n of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w]) {
        if (n >= 0 && n < all && region[n]! >= 0) ids.add(region[n]!);
      }
    }
    return [...ids].sort((a, b) => a - b);
  });
  return {
    geo: { width: w, height: h, originX: t.originX, originZ: t.originZ, cellM: t.cellM },
    region,
    regionAreaM2,
    fortRegions,
    seals,
    from,
  };
}

/**
 * Opření konce `end` otevřené čáry (od `inner` ven): první sráz či voda v ose čáry do
 * `openEndReachM` – bod, kam se čára prodlouží; nic na dosah – žádný bod.
 */
function sealedEnd(geo: MarchGeometry, block: Uint8Array, end: Pos, inner: Pos): Pos[] {
  const dx = end.x - inner.x;
  const dz = end.z - inner.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  if (!(len > 0)) return [];
  const step = geo.cellM / 2;
  for (let d = step; d <= FORTIFICATIONS.outline.openEndReachM + 1e-9; d += step) {
    const p = { x: end.x + (dx / len) * d, z: end.z + (dz / len) * d };
    const c = cellAt(geo, p);
    if (c >= 0 && block[c] === BARRIER) return [p];
  }
  return [];
}

/** Uzavírá otevřená hradba `fort` (pořadí ve vsi) spolu s terénem nějakou plochu? */
export function fortEnclosed(enc: FortEnclosure, fort: number): boolean {
  return (enc.fortRegions[fort]?.length ?? 0) > 0;
}

/** Leží bod `p` v ploše, kterou uzavírá otevřená hradba `fort`? */
export function enclosureContains(enc: FortEnclosure, fort: number, p: Pos): boolean {
  const c = cellAt(enc.geo, p);
  if (c < 0) return false;
  const id = enc.region[c]!;
  return id >= 0 && (enc.fortRegions[fort]?.includes(id) ?? false);
}

/** Dojde se na bod `p` od okraje mapy bez přechodu hradby (průchozí buňka dosažená vyplněním)? */
export function enclosureOutside(enc: FortEnclosure, p: Pos): boolean {
  const c = cellAt(enc.geo, p);
  return c >= 0 && enc.from[c] !== -2;
}

/**
 * Bod uvnitř plochy, kterou uzavírá otevřená hradba `fort` – buňka plochy nejblíž jejímu těžišti
 * (při shodě nižší index); null, když hradba nic neuzavírá. Střed útočiště pro boj a útěk.
 */
export function enclosureCenter(enc: FortEnclosure, fort: number): Pos | null {
  const ids = enc.fortRegions[fort] ?? [];
  if (ids.length === 0) return null;
  const { geo, region } = enc;
  const inside = (c: number): boolean => region[c]! >= 0 && ids.includes(region[c]!);
  let n = 0;
  let si = 0;
  let sj = 0;
  for (let c = 0; c < region.length; c++) {
    if (!inside(c)) continue;
    n++;
    si += c % geo.width;
    sj += Math.floor(c / geo.width);
  }
  if (n === 0) return null;
  const ci = si / n;
  const cj = sj / n;
  let best = -1;
  let bestD = Infinity;
  for (let c = 0; c < region.length; c++) {
    if (!inside(c)) continue;
    const di = (c % geo.width) - ci;
    const dj = Math.floor(c / geo.width) - cj;
    const d = di * di + dj * dj;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return {
    x: geo.originX + (best % geo.width) * geo.cellM,
    z: geo.originZ + Math.floor(best / geo.width) * geo.cellM,
  };
}

/**
 * Plocha útočiště otevřené hradby `fort` (m²). Plochu společnou víc hradbám (plošina se dvěma
 * šíjemi) dostane jen první z nich, další 0 – útočiště je jedno.
 */
export function enclosureAreaM2(enc: FortEnclosure, fort: number): number {
  let sum = 0;
  for (const id of enc.fortRegions[fort] ?? []) {
    const shared = enc.fortRegions.some((ids, other) => other < fort && ids.includes(id));
    if (!shared) sum += enc.regionAreaM2[id]!;
  }
  return sum;
}

/**
 * Cesta ven od bodu `p` (m) – buňky od `p` po okraj mapy, kudy vyplnění přišlo; null, když je `p`
 * uvnitř (nebo v překážce či mimo mapu).
 */
export function leakPath(enc: FortEnclosure, p: Pos): Pos[] | null {
  let c = cellAt(enc.geo, p);
  if (c < 0 || enc.from[c] === -2) return null;
  const { geo } = enc;
  const path: Pos[] = [];
  while (c >= 0) {
    path.push({
      x: geo.originX + (c % geo.width) * geo.cellM,
      z: geo.originZ + Math.floor(c / geo.width) * geo.cellM,
    });
    c = enc.from[c]!;
  }
  return path;
}

/**
 * Na které straně čáry `line` (m, ve směru bodů) leží uzavřená plocha: vzorky 1,5 buňky od čáry
 * vpravo a vlevo; strana, kde je víc vzorků uvnitř. Žádný uvnitř – null.
 */
export function enclosedSide(enc: FortEnclosure, line: readonly Pos[]): 'right' | 'left' | null {
  const off = enc.geo.cellM * 1.5;
  let right = 0;
  let left = 0;
  for (let k = 0; k + 1 < line.length; k++) {
    const a = line[k]!;
    const b = line[k + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (!(len > 0)) continue;
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    // vpravo ve směru bodů (x východ, z sever): (dz, −dx)
    const rx = (dz / len) * off;
    const rz = (-dx / len) * off;
    const cr = cellAt(enc.geo, { x: mx + rx, z: mz + rz });
    const cl = cellAt(enc.geo, { x: mx - rx, z: mz - rz });
    if (cr >= 0 && enc.region[cr]! >= 0) right++;
    if (cl >= 0 && enc.region[cl]! >= 0) left++;
  }
  if (right === 0 && left === 0) return null;
  return right >= left ? 'right' : 'left';
}
