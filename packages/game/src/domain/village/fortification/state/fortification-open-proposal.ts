import type { Landscape, ObstacleLayer } from '../../../landscape';
import {
  enclosureAreaM2,
  enclosurePassages,
  terrainBarrier,
  terrainEnclosure,
  type EnclosureLine,
  type EnclosurePassages,
  type FortEnclosure,
} from '../../../war/fort-enclosure';
import { bridgeCells, type MarchGeometry, type Pos } from '../../../war/march-grid';
import {
  BASE_AXIS,
  BASE_STEEP,
  BASE_WATER,
  marchTerrain,
  supercover,
  type MarchTerrain,
} from '../../../war/march-terrain';
import { fortOutlineOf, hullOffsetPoints } from '..';
import { fortificationOutline } from '../outline';
import {
  checkFortificationPlacement,
  openFortTerrainReason,
  openFortsClash,
  type FortPlacementCheck,
} from '../../placement/placement-fortifications';
import { placementVillageOf } from '../../placement/placement-village';
import type { Point } from '../../placement/polygon';
import { FORTIFICATIONS } from '../../rules/rules-fortifications';
import type { FortKind, VillageState } from '../../types';
import { baseOffset, centroid, fortificationCore } from './fortification-proposal';

// Návrh otevřených hradeb správce (fortifications.md – Opevnění opřené o terén, Správce: čára přes
// šíji proti obvodu; návrh Clauda 21. 12. 2026): od stavby jádra vsi vede cesta ven na okraj mapy
// (`leakPath` uzávěry); v buňkách cesty se zkusí příčky od překážky k překážce (sráz, hluboká voda)
// v osmi směrech a vezme se nejkratší, která leží dost daleko od jádra a projde kontrolou umístění
// (zkoušejí se všechny do zbývající meze délky – Martin 22. 12. 2026: „DOlaď ty věci co zbývají“).
// S čarou se uzávěra spočte znovu a hledá se další cesta ven – dokud ves není uzavřená, nebo dokud
// čáry nejsou delší než obvod (pak se zahodí). Jen det-math – počítá server i prohlížeč.

type Terrain = Pick<MarchTerrain, keyof MarchGeometry | 'base'>;

/** Směry příček (osm přímek buňkou) – jednotkové vektory. */
const DIRECTIONS: readonly (readonly [number, number])[] = (
  [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
    [2, 1],
    [1, 2],
    [2, -1],
    [1, -2],
  ] as const
).map(([x, z]) => {
  const len = Math.sqrt(x * x + z * z);
  return [x / len, z / len] as const;
});

/**
 * Kolik buněk uzávěr drží paměť procesu dohromady (všechny terény) – ≈ 10 uzávěr celé mapy
 * 128 × 128 políček (8 B na buňku ≈ 50 MB); výřez kolem vsi je mnohem menší. Výkon, ne pravidlo.
 */
const MEMO_CELLS = 6_000_000;

/** Uzávěra čar s komponentami překážek (pro příčky) – čistá funkce terénu, průchodů a čar. */
interface Field {
  /** Odkud vyplnění zvenku do buňky přišlo (`FortEnclosure.from`; −2 = nedosažená). */
  from: Int32Array;
  /** Plocha, kterou čáry s terénem uzavírají (m²). */
  areaM2: number;
  /** Číslo souvislé překážky buňky (sráz, voda a čáry hradeb; sousedé i úhlopříčně), −1 = volná. */
  comp: Int32Array;
  /** Všechny příčky cesty ven od buňky (klíč buňka) spočtené s paprsky do `capM`. */
  chords: Map<number, { capM: number; chords: Chord[] }>;
}

/** Příčka od překážky k překážce přes buňku cesty ven. */
interface Chord {
  /** Středy buněk překážek na koncích. */
  a: Pos;
  b: Pos;
  lengthM: number;
  /** Délka obou paprsků z buňky cesty dohromady (m) a klíč dvojice buněk překážek. */
  rayM: number;
  pair: string;
  /** Oba konce na téže souvislé překážce – čára s ní tvoří uzavřený oblouk. */
  closing: boolean;
  /** Pořadí buňky na cestě ven a směr – pevné pořadí při shodě délky. */
  order: number;
}

/** Paměť uzávěr celého procesu (od nejdéle nepoužité) – klíč číslo terénu, průchody a čáry. */
const fieldMemo = new Map<string, Field>();
let fieldMemoCells = 0;
const terrainIds = new WeakMap<Terrain, number>();
let terrainCount = 0;
const barrierMemo = new WeakMap<Terrain, Map<string, Uint8Array>>();

function cellAt(geo: MarchGeometry, p: Pos): number {
  const i = Math.round((p.x - geo.originX) / geo.cellM);
  const j = Math.round((p.z - geo.originZ) / geo.cellM);
  if (i < 0 || j < 0 || i >= geo.width || j >= geo.height) return -1;
  return j * geo.width + i;
}

function cellCenter(geo: MarchGeometry, c: number): Pos {
  return {
    x: geo.originX + (c % geo.width) * geo.cellM,
    z: geo.originZ + Math.floor(c / geo.width) * geo.cellM,
  };
}

/** Klíč průchodů: buňky překážek, které mosty a cesty otevírají (jen ty uzávěru mění). */
function passageKey(t: Terrain, passages: EnclosurePassages): string {
  const cells = new Set<number>();
  const open = (c: number): void => {
    const b = t.base[c]!;
    if ((b & (BASE_WATER | BASE_STEEP)) !== 0 && (b & BASE_AXIS) === 0) cells.add(c);
  };
  for (const bridge of passages.bridges) bridgeCells(t, bridge.ends, open);
  for (const road of passages.roads) {
    for (let k = 0; k + 1 < road.length; k++) supercover(t, road[k]!, road[k + 1]!, open);
  }
  return [...cells].sort((a, b) => a - b).join(',');
}

function remember<T>(memo: Map<string, T>, key: string, make: () => T, keep: number): T {
  const known = memo.get(key);
  if (known !== undefined) return known;
  const made = make();
  memo.set(key, made);
  if (memo.size > keep) memo.delete(memo.keys().next().value!);
  return made;
}

function barrierOf(t: Terrain, passages: EnclosurePassages, key: string): Uint8Array {
  let memo = barrierMemo.get(t);
  if (!memo) barrierMemo.set(t, (memo = new Map()));
  return remember(memo, key, () => terrainBarrier(t, passages), 2);
}

/** Souvislé překážky uzávěry (sousedé i úhlopříčně – mezi nimi se neprojde). */
function components(enc: FortEnclosure): Int32Array {
  const { width: w, height: h } = enc.geo;
  const all = w * h;
  const comp = new Int32Array(all).fill(-1);
  const blocked = (c: number): boolean => enc.from[c] === -2 && enc.region[c] === -1;
  const stack = new Int32Array(all);
  let id = 0;
  for (let start = 0; start < all; start++) {
    if (comp[start] !== -1 || !blocked(start)) continue;
    let top = 0;
    stack[top++] = start;
    comp[start] = id;
    while (top > 0) {
      const c = stack[--top]!;
      const i = c % w;
      const j = (c - i) / w;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
          const n = nj * w + ni;
          if (comp[n] !== -1 || !blocked(n)) continue;
          comp[n] = id;
          stack[top++] = n;
        }
      }
    }
    id++;
  }
  return comp;
}

function fieldOf(
  t: Terrain,
  passages: EnclosurePassages,
  passKey: string,
  lines: readonly EnclosureLine[],
): Field {
  let id = terrainIds.get(t);
  if (id === undefined) terrainIds.set(t, (id = terrainCount++));
  const key = `${id}|${passKey}|${lines
    .map((l) => `${l.open ? 'o' : 'c'}${l.line.map((p) => `${p.x},${p.z}`).join(';')}`)
    .join('|')}`;
  const known = fieldMemo.get(key);
  if (known) {
    // naposledy použitá na konec – zahazuje se od nejdéle nepoužité
    fieldMemo.delete(key);
    fieldMemo.set(key, known);
    return known;
  }
  const enc = terrainEnclosure(t, lines, passages);
  let areaM2 = 0;
  for (let f = 0; f < lines.length; f++) areaM2 += enclosureAreaM2(enc, f);
  const field: Field = { from: enc.from, areaM2, comp: components(enc), chords: new Map() };
  fieldMemo.set(key, field);
  fieldMemoCells += field.from.length;
  for (const [old, f] of fieldMemo) {
    if (fieldMemoCells <= MEMO_CELLS || old === key) break;
    fieldMemo.delete(old);
    fieldMemoCells -= f.from.length;
  }
  return field;
}

/** První překážka terénu v polopřímce z `from` směrem `u` do `capM`; čára hradby či okraj – null. */
function rayHit(
  t: Terrain,
  field: Field,
  barrier: Uint8Array,
  from: Pos,
  ux: number,
  uz: number,
  capM: number,
): { cell: number; distM: number } | null {
  const step = t.cellM / 2;
  for (let n = 1; n * step <= capM; n++) {
    const c = cellAt(t, { x: from.x + ux * n * step, z: from.z + uz * n * step });
    if (c < 0) return null;
    if (field.comp[c]! >= 0) return barrier[c] === 1 ? { cell: c, distM: n * step } : null;
  }
  return null;
}

/** Příčky do délky paprsků `capM` – každá dvojice buněk překážek jednou (první v pořadí cesty). */
function withinCap(chords: readonly Chord[], capM: number): Chord[] {
  const seen = new Set<string>();
  const out: Chord[] = [];
  for (const ch of chords) {
    if (ch.rayM > capM || seen.has(ch.pair)) continue;
    seen.add(ch.pair);
    out.push(ch);
  }
  return out;
}

/**
 * Příčky cesty ven od buňky `start`, jejichž paprsky měří dohromady nejvýš `capM` (v pořadí cesty
 * a směrů). Výsledek nezávisí na tom, co už paměť drží.
 */
function chordsFrom(
  t: Terrain,
  field: Field,
  barrier: Uint8Array,
  start: number,
  capM: number,
): Chord[] {
  const known = field.chords.get(start);
  if (known && known.capM >= capM) return withinCap(known.chords, capM);
  const chords: Chord[] = [];
  let c = start;
  let k = 0;
  while (c >= 0) {
    const at = cellCenter(t, c);
    DIRECTIONS.forEach(([ux, uz], d) => {
      const one = rayHit(t, field, barrier, at, ux, uz, capM);
      if (!one) return;
      const two = rayHit(t, field, barrier, at, -ux, -uz, capM - one.distM);
      if (!two) return;
      const a = cellCenter(t, one.cell);
      const b = cellCenter(t, two.cell);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      chords.push({
        a,
        b,
        lengthM: Math.sqrt(dx * dx + dz * dz),
        rayM: one.distM + two.distM,
        pair: `${Math.min(one.cell, two.cell)}:${Math.max(one.cell, two.cell)}`,
        closing: field.comp[one.cell] === field.comp[two.cell],
        order: k * DIRECTIONS.length + d,
      });
    });
    c = field.from[c]!;
    k++;
  }
  field.chords.set(start, { capM, chords });
  return withinCap(chords, capM);
}

/** Vzdálenost bodu `p` od úsečky `a`–`b` (m). */
function distToSegment(p: Point, a: Pos, b: Pos): number {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const len2 = ex * ex + ez * ez;
  const s = len2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a.x) * ex + (p[1] - a.z) * ez) / len2)) : 0;
  const dx = p[0] - (a.x + ex * s);
  const dz = p[1] - (a.z + ez * s);
  return Math.sqrt(dx * dx + dz * dz);
}

/** Čára, která se má postavit: body (konce kousek před překážkou) a délka hradby (m). */
export interface PlacedLine {
  points: Point[];
  lengthM: number;
}

/** Vstup hledání čar na terénu. */
export interface OpenFortSearch {
  /** Obrysy staveb jádra vsi (m) – všechny musí skončit uvnitř. */
  core: readonly (readonly Point[])[];
  /** Stojící hradby vsi (otevřené i obvody) – čáry k nim jen přibývají. */
  existing: readonly EnclosureLine[];
  passages: EnclosurePassages;
  /** Nejmenší vzdálenost čáry od staveb jádra (m). */
  minDistM: number;
  /** Čáry dohromady musí být kratší (m) – délka obvodu, se kterým se porovnávají. */
  maxLengthM: number;
  /**
   * Umístění čáry mezi středy buněk překážek `a` a `b` (už přijaté čáry v `placed`): body a délka,
   * nebo null, když tam hradba stát nesmí.
   */
  place: (a: Pos, b: Pos, placed: readonly PlacedLine[]) => PlacedLine | null;
}

/** Návrh otevřených hradeb: čáry, jejich délka dohromady a plocha, kterou s terénem uzavřou. */
export interface OpenFortLines {
  lines: Point[][];
  lengthM: number;
  areaM2: number;
}

function lineOf(points: readonly Point[]): EnclosureLine {
  return { open: true, line: points.map((p) => ({ x: p[0], z: p[1] })) };
}

/**
 * Výsledek hledání bez zbytečných čar: hledání bere příčky od nejkratší, takže cestou přidá
 * i krátké zátky v koutech srázu, které únik jen odkloní – jakmile ves uzavře delší čára, nic
 * nedrží. Čára, bez které se od žádné stavby ven nedojde, se vypustí (v pořadí, jak přibývaly).
 */
function withoutIdle(
  t: Terrain,
  input: OpenFortSearch,
  passKey: string,
  centres: readonly Point[],
  placed: readonly PlacedLine[],
): OpenFortLines {
  const fieldFor = (kept: readonly PlacedLine[]): Field =>
    fieldOf(t, input.passages, passKey, [...input.existing, ...kept.map((l) => lineOf(l.points))]);
  const enclosed = (field: Field): boolean =>
    centres.every((p) => {
      const c = cellAt(t, { x: p[0], z: p[1] });
      return c < 0 || field.from[c] === -2;
    });
  let kept = [...placed];
  for (const line of placed) {
    if (kept.length === 1) break;
    const rest = kept.filter((l) => l !== line);
    if (enclosed(fieldFor(rest))) kept = rest;
  }
  return {
    lines: kept.map((l) => l.points),
    lengthM: kept.reduce((sum, l) => sum + l.lengthM, 0),
    areaM2: fieldFor(kept).areaM2,
  };
}

/** Jedno hledání: `closingFirst` bere napřed příčky, které se opírají o tutéž překážku. */
function search(t: Terrain, input: OpenFortSearch, closingFirst: boolean): OpenFortLines | null {
  const passKey = passageKey(t, input.passages);
  const barrier = barrierOf(t, input.passages, passKey);
  const centres = input.core.map((polygon) => centroid(polygon));
  const placed: PlacedLine[] = [];
  let used = 0;
  for (;;) {
    const lines = [...input.existing, ...placed.map((l) => lineOf(l.points))];
    const field = fieldOf(t, input.passages, passKey, lines);
    let start = -1;
    for (const p of centres) {
      const c = cellAt(t, { x: p[0], z: p[1] });
      if (c >= 0 && field.from[c] !== -2) {
        start = c;
        break;
      }
    }
    if (start < 0) {
      // ven se nedojde od žádné stavby – bez nové čáry není co navrhovat
      if (placed.length === 0) return null;
      return withoutIdle(t, input, passKey, centres, placed);
    }
    const chords = chordsFrom(t, field, barrier, start, input.maxLengthM - used)
      .filter((ch) =>
        input.core.every((polygon) =>
          polygon.every((p) => distToSegment(p, ch.a, ch.b) >= input.minDistM),
        ),
      )
      .sort(
        (x, y) =>
          (closingFirst ? Number(y.closing) - Number(x.closing) : 0) ||
          x.lengthM - y.lengthM ||
          x.order - y.order,
      );
    let next: PlacedLine | null = null;
    // od nejkratší, dokud některá neprojde kontrolou umístění – delší než zbývající mez délky
    // příčky nejsou (`chordsFrom`)
    for (const ch of chords) {
      next = input.place(ch.a, ch.b, placed);
      if (next) break;
    }
    if (!next) return null;
    used += next.lengthM;
    if (!(used < input.maxLengthM)) return null;
    placed.push(next);
  }
}

/**
 * Otevřené hradby, které s terénem `t` uzavřou stavby jádra (fortifications.md – Opevnění opřené
 * o terén, Správce): dvě hledání (napřed příčky opřené o tutéž překážku / napřed nejkratší) a
 * z nich kratší výsledek; null, když ves čarami kratšími než `maxLengthM` uzavřít nejde, nebo když
 * se od staveb ven nedojde ani bez čar. Čistá funkce vstupu (uzávěry si pamatuje podle terénu,
 * průchodů a čar).
 */
export function openFortLines(t: Terrain, input: OpenFortSearch): OpenFortLines | null {
  if (input.core.length === 0 || !(input.maxLengthM > 0)) return null;
  const first = search(t, input, true);
  const second = search(t, first ? { ...input, maxLengthM: first.lengthM } : input, false);
  return second ?? first;
}

/** Má terén aspoň jednu překážku uzávěry (sráz, hluboká voda)? Jednou na terén. */
const anyBarrier = new WeakMap<Terrain, boolean>();
function hasBarrier(t: Terrain): boolean {
  let known = anyBarrier.get(t);
  if (known === undefined) {
    known = false;
    for (let c = 0; c < t.base.length && !known; c++) {
      const b = t.base[c]!;
      known = (b & (BASE_WATER | BASE_STEEP)) !== 0 && (b & BASE_AXIS) === 0;
    }
    anyBarrier.set(t, known);
  }
  return known;
}

/** Kolik naposledy použitých výřezů terénu drží paměť na jednu krajinu. */
const MEMO_WINDOWS = 4;
const windowMemo = new WeakMap<Terrain, Map<string, Terrain>>();

/**
 * Výřez terénu `t` kolem staveb jádra `core` rozšířený o `reachM` (m) – buňky leží na buňkách
 * terénu. Okraj výřezu je pro uzávěru „venku“: co je uzavřené ve výřezu, je uzavřené i na mapě.
 * Správce hledá po celé mapě – výřez slouží testům a měření.
 */
function windowTerrain(t: Terrain, core: readonly (readonly Point[])[], reachM: number): Terrain {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const polygon of core) {
    for (const p of polygon) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[1]);
      z1 = Math.max(z1, p[1]);
    }
  }
  const cell = (v: number, origin: number): number => Math.round((v - origin) / t.cellM);
  const i0 = Math.max(0, cell(x0 - reachM, t.originX));
  const i1 = Math.min(t.width - 1, cell(x1 + reachM, t.originX));
  const j0 = Math.max(0, cell(z0 - reachM, t.originZ));
  const j1 = Math.min(t.height - 1, cell(z1 + reachM, t.originZ));
  if (i1 < i0 || j1 < j0) return t;
  let memo = windowMemo.get(t);
  if (!memo) windowMemo.set(t, (memo = new Map()));
  return remember(
    memo,
    `${i0},${j0},${i1},${j1}`,
    () => {
      const width = i1 - i0 + 1;
      const height = j1 - j0 + 1;
      const base = new Uint8Array(width * height);
      for (let j = 0; j < height; j++) {
        const from = (j0 + j) * t.width + i0;
        base.set(t.base.subarray(from, from + width), j * width);
      }
      return {
        width,
        height,
        originX: t.originX + i0 * t.cellM,
        originZ: t.originZ + j0 * t.cellM,
        cellM: t.cellM,
        base,
      };
    },
    MEMO_WINDOWS,
  );
}

/** Kolik výsledků kontroly terénu drží paměť na jednu krajinu a druh. */
const MEMO_TERRAIN_FITS = 20_000;
const terrainFitMemo = new WeakMap<Landscape, Map<FortKind, Map<string, boolean>>>();

/**
 * Projde otevřená čára druhu `kind` přes dva body terénem (pás v krajině, mimo vodu a sráz –
 * `openFortTerrainReason` s vnitřkem na obou stranách)? Čistá funkce krajiny – výsledky se
 * pamatují v procesu (návrh se počítá každý tik správce pod hrozbou).
 */
function terrainFits(landscape: Landscape, kind: FortKind): (points: readonly Point[]) => boolean {
  let kinds = terrainFitMemo.get(landscape);
  if (!kinds) terrainFitMemo.set(landscape, (kinds = new Map()));
  let memo = kinds.get(kind);
  if (!memo) kinds.set(kind, (memo = new Map()));
  const known = memo;
  return (points) => {
    const [a, b] = [points[0]!, points[1]!];
    return remember(
      known,
      `${a[0]},${a[1]};${b[0]},${b[1]}`,
      () =>
        openFortTerrainReason(landscape, [a, b], kind) === null &&
        openFortTerrainReason(landscape, [b, a], kind) === null,
      MEMO_TERRAIN_FITS,
    );
  };
}

/**
 * Délka obvodu druhu `kind` těsně kolem jádra vsi (výchozí odstup návrhu) bez kontroly umístění –
 * mez práce pro čáry vsi, kolem které obvod postavit nejde; bez jádra null.
 */
export function coreRingLengthM(
  state: VillageState,
  landscape: Landscape,
  kind: FortKind,
): number | null {
  const core = fortificationCore(state, landscape);
  if (core.length === 0) return null;
  return fortificationOutline(hullOffsetPoints(core, baseOffset(kind)), kind)?.lengthM ?? null;
}

/**
 * Otevřené hradby správce druhu `kind` (fortifications.md – Opevnění opřené o terén, Správce):
 * čáry od překážky k překážce, které spolu s terénem a stojícími hradbami vsi uzavřou stavby jádra
 * a jsou dohromady kratší než `maxLengthM` (délka obvodu); útočiště za nimi musí pojmout `needM2`
 * – jinak se čáry hledají dál od jádra (odstup po 5 m víc, nejvýš `maxSteps` kroků jako u obvodu).
 * Konec čáry stojí kousek před překážkou (do `openEndReachM` – opře se sám) tak, aby čára prošla
 * kontrolou umístění s vnitřkem na kterékoli straně; čáry téhož návrhu si nesmějí překážet
 * (`openFortsClash`). Hledá se po celé mapě (Martin 22. 12. 2026: „DOlaď ty věci co zbývají“ –
 * žádná mez dosahu navíc; návrh Clauda, 22. 12. 2026); `reachM` zúží hledání na výřez do této
 * vzdálenosti od staveb jádra (jen testy a měření). Mapa bez srázu a hluboké vody, ves bez jádra
 * nebo nic nevyhoví – null. Výsledek je čistá funkce vstupu – paměť procesu drží jen čisté
 * mezivýsledky (uzávěry čar podle terénu, průchodů a čar; terén pod čarou podle krajiny).
 */
export function stewardOpenFortProposal(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  kind: FortKind,
  needM2: number,
  maxSteps: number,
  maxLengthM: number,
  reachM = Infinity,
): OpenFortLines | null {
  if (!(maxLengthM > 0)) return null;
  const core = fortificationCore(state, landscape);
  if (core.length === 0) return null;
  const whole = marchTerrain(landscape);
  const t = reachM === Infinity ? whole : windowTerrain(whole, core, reachM);
  if (!hasBarrier(t)) return null;
  const village = placementVillageOf(state, day);
  const existing = (state.fortifications ?? []).map((fort): EnclosureLine => {
    const outline = fortOutlineOf(landscape, fort);
    const line = (outline?.polyline ?? []).map((p) => ({ x: p[0], z: p[1] }));
    if (outline && !outline.open && line.length > 0) line.push(line[0]!);
    return { open: fort.open === true, line };
  });
  const reach = FORTIFICATIONS.outline.openEndReachM;
  const fits = terrainFits(landscape, kind);
  // kontrola umístění je drahá – jedna příčka se během návrhu (obě hledání, kroky odstupu)
  // kontroluje jednou; s přijatými čarami návrhu se jen hlídá dotyk
  const alone = new Map<string, PlacedLine | null>();
  const check = (points: Point[]): FortPlacementCheck =>
    checkFortificationPlacement(
      landscape,
      village,
      obstacles,
      points,
      kind,
      undefined,
      undefined,
      true,
      true,
    );
  // stranu vnitřku určí až založení (`orientOpenFort`) a vyhrazený pás není souměrný – čára musí
  // projít s vnitřkem na obou stranách
  const bothWays = (points: Point[]): number | null => {
    const one = check(points);
    if (!one.ok || !one.outline) return null;
    return check([points[1]!, points[0]!]).ok ? one.outline.lengthM : null;
  };
  const placeLine = (a: Pos, b: Pos): PlacedLine | null => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    // konec čáry o buňku až `openEndReachM` před překážkou – co nejblíž, kde pás neleží mimo
    // krajinu, na vodě ani na srázu (jiný důvod kratší čára nespraví)
    for (let trim = t.cellM; trim <= reach + 1e-9; trim += t.cellM) {
      if (!(len > 2 * trim)) return null;
      const ux = (dx / len) * trim;
      const uz = (dz / len) * trim;
      const points: Point[] = [
        [a.x + ux, a.z + uz],
        [b.x - ux, b.z - uz],
      ];
      if (!fits(points)) continue;
      const lengthM = bothWays(points);
      return lengthM === null ? null : { points, lengthM };
    }
    return null;
  };
  const place: OpenFortSearch['place'] = (a, b, placed) => {
    const key = `${a.x},${a.z};${b.x},${b.z}`;
    let line = alone.get(key);
    if (line === undefined) alone.set(key, (line = placeLine(a, b)));
    if (!line || placed.length === 0) return line;
    // s přijatými čarami návrhu si nesmí překážet (kontrola umístění je nezná)
    const others = placed.map((l) => l.points);
    return openFortsClash(landscape, line.points, kind, others) ? null : line;
  };
  const passages = enclosurePassages(state, day);
  for (let step = 0; step <= maxSteps; step++) {
    const found = openFortLines(t, {
      core,
      existing,
      passages,
      minDistM: baseOffset(kind) + step * FORTIFICATIONS.proposal.stewardGrowStepM,
      maxLengthM,
      place,
    });
    if (!found) return null;
    if (found.areaM2 >= needM2) return found;
  }
  return null;
}
