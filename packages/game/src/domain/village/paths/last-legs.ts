// Mapa posledních kusů (building-paths.md – Chůze po síti, pravidla 6 a 7): mimo cestu se jde jen
// poslední kus k cíli, který cestu nemá (pole, les, voda, louka, kraj mapy), a ten obejde
// neprůchodné (voda bez brodu, svah nad 0,30, plot, hustý les). Jedna Dijkstra po mřížce chodců
// (`villageWalkGrid` – tytéž ceny kroku jako hledání tras, skutečné rychlosti, bez zvyku) ze všech
// buněk sítě najednou: cena kroku je souměrná (průměr buněk), takže hledání od sítě ven je
// hledání od každého cíle k síti – každá buňka okna zná cenu posledního kusu, směr k síti a buňku
// sítě, kam dojde. Poslední kus se tak spočítá jednou pro každý cíl, ne pro každou domácnost
// (pravidlo 7). Deterministická vrstva (jen přesná aritmetika – soubor hlídá ESLint jako síť
// pěšin).

import { length2 } from '../../landscape';
import { type Grid, cellX, cellZ } from './network-grid';
import { NEIGHBOURS_8, quantizedStep } from './network-search';
import { SQRT2 } from './network-types';
import type { WalkRoad } from './walking';

/** `LastLegMap.toward` buňky sítě – poslední kus tu končí. */
export const LEG_NETWORK = -1;

/** `LastLegMap.toward` buňky, odkud se k síti nedojde (cena Infinity). */
export const LEG_UNREACHABLE = -2;

/**
 * Mapa posledních kusů po buňkách mřížky chodců: `cost[c]` m chůze (součet `quantizedStep` –
 * skutečné rychlosti, bez zvyku `ROUTE_HABIT`) od buňky `c` k nejbližší buňce sítě; `toward[c]`
 * směr (index v `NEIGHBOURS_8`) k další buňce k síti, `LEG_NETWORK` buňka sítě, `LEG_UNREACHABLE`
 * nedosažitelná; `attach[c]` buňka sítě, kam poslední kus z `c` dojde (nedosažitelná −1).
 */
export interface LastLegMap {
  grid: Grid;
  cost: Float64Array;
  toward: Int8Array;
  attach: Int32Array;
}

/**
 * Živá pevná cesta sítě pro napojení a chůzi po síti – `Road` vsi (id, osa, stupeň, mokřina
 * a brody, stromy); opuštěná (`abandoned` – pod stavbou) do sítě nepatří.
 */
export interface NetworkRoad extends WalkRoad {
  id: number;
  abandoned?: true | undefined;
}

/**
 * Napojení na síť: bod osy cesty `roadId` (`along` m od začátku osy, souřadnice `x`, `z`), kde
 * poslední kus začíná nebo končí.
 */
export interface RoadAttach {
  roadId: number;
  along: number;
  x: number;
  z: number;
}

/**
 * Poslední kus k cíli: buňka cíle `from` (z víc buněk ta s nejkratším kusem), buňky od ní k síti
 * (`cells` – první `from`, poslední buňka sítě), cena chůze `costM` (m) a napojení na osu cesty.
 */
export interface LastLeg {
  from: number;
  cells: number[];
  costM: number;
  attach: RoadAttach;
}

/** Index opačného směru v `NEIGHBOURS_8` (krok k síti je opačný krok hledání). */
const OPPOSITE = Int8Array.from(
  NEIGHBOURS_8.map(([di, dj]) => NEIGHBOURS_8.findIndex(([a, b]) => a === -di && b === -dj)),
);

/**
 * Paměť map (jen zrychlení, výsledek týž): mapa je funkce rozměrů mřížky, cen buněk `base`,
 * velikosti buňky a sítě – nic jiného z mřížky nečte. Pamatují se mapy posledních `LEG_MEMO_GRIDS`
 * mřížek podle obsahu (kopie cen), u každé nejvýš `LEG_MEMO_MAPS` map: nad touž mřížkou se střídá
 * síť chůze, části sítě a místa (`placesDay` – táž síť jako síť chůze), a mřížka spočítaná znovu
 * v jiný den nebo večer téhož dne se stejným obsahem mapy převezme (přepočet chůze ji počítá
 * znovu se změnou otisku i dne). Podle obsahu, ne podle vsi – stejný obsah dá stejnou mapu, ať je
 * mřížka čí chce.
 */
interface LegMemo {
  width: number;
  height: number;
  cellM: number;
  base: Float32Array;
  maps: { network: Uint8Array; map: LastLegMap }[];
}

/** Kolik posledních mřížek si paměť map drží (večerní a ranní přepočet téže mapy). */
const LEG_MEMO_GRIDS = 2;

/** Kolik map nad jednou mřížkou si paměť drží (síť chůze, části sítě, místa). */
const LEG_MEMO_MAPS = 8;

/** Mřížky v paměti map – naposled použitá první. */
const legMemos: LegMemo[] = [];

function sameMask(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
  return true;
}

function sameBase(a: Float32Array, b: Float32Array): boolean {
  if (a.length !== b.length) return false;
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
  return true;
}

/** Mřížka v paměti map se stejným obsahem jako `grid` (posune se na začátek), nebo nová. */
function legMemoOf(grid: Grid): LegMemo {
  const at = legMemos.findIndex(
    (m) =>
      m.width === grid.width &&
      m.height === grid.height &&
      m.cellM === grid.cellM &&
      sameBase(m.base, grid.base),
  );
  const memo =
    at >= 0
      ? legMemos.splice(at, 1)[0]!
      : {
          width: grid.width,
          height: grid.height,
          cellM: grid.cellM,
          base: grid.base.slice(),
          maps: [],
        };
  legMemos.unshift(memo);
  if (legMemos.length > LEG_MEMO_GRIDS) legMemos.pop();
  return memo;
}

/**
 * Mapa posledních kusů (building-paths.md – pravidla 6 a 7): Dijkstra ze všech průchodných buněk
 * s `network[c] = 1` (cena 0) najednou po 8-okolí s cenou kroku jako hledání tras
 * (`stepCostBetween` z ceny buněk `grid.base`; úhlopříčně jen kolem průchodných rohů). Mřížka jako
 * hledání tras (`villageWalkGrid` – voda bez brodu, svah nad `CLIMB_SLOPE`, ploty a domy
 * neprůchodné, překážky dražší). Remíza: ze stejně drahých předchůdců vyhraje nižší index buňky.
 * Bez sítě (samé nuly) jsou všechny buňky `LEG_UNREACHABLE`. Mapa se pamatuje (`legMemos`) – pro
 * tutéž mřížku a síť vrátí týž objekt, pro mřížku se stejným obsahem mapu se stejnými poli (nic
 * v nich neměnit).
 */
export function lastLegMap(grid: Grid, network: Uint8Array): LastLegMap {
  const memo = legMemoOf(grid);
  let same: LastLegMap | null = null;
  for (const known of memo.maps) {
    if (!sameMask(known.network, network)) continue;
    if (known.map.grid === grid) return known.map;
    same ??= known.map;
  }
  const map = same
    ? { grid, cost: same.cost, toward: same.toward, attach: same.attach }
    : computeLastLegMap(grid, network);
  memo.maps.unshift({ network: network.slice(), map });
  if (memo.maps.length > LEG_MEMO_MAPS) memo.maps.pop();
  return map;
}

/** Posun indexu buňky k sousedovi `NEIGHBOURS_8` – sloupec a řádek. */
const DI = Int8Array.from(NEIGHBOURS_8.map((n) => n[0]));
const DJ = Int8Array.from(NEIGHBOURS_8.map((n) => n[1]));

/**
 * Záznamy hledání po přihrádkách podle ceny (`LegBuckets`): přihrádka `b` drží záznamy s cenou
 * v [b × šířka, (b + 1) × šířka); šířka je nejlevnější možný krok mřížky, takže krok z přihrádky
 * vede vždy až do pozdější a záznamy jedné přihrádky jsou hotové v libovolném pořadí.
 */
class LegBuckets {
  private cells = new Int32Array(1 << 16);
  private keys = new Float64Array(1 << 16);
  private next = new Int32Array(1 << 16);
  private size = 0;
  private heads = new Int32Array(1024).fill(-1);
  /** Nejvyšší přihrádka se záznamem. */
  last = -1;

  constructor(private readonly width: number) {}

  push(cell: number, key: number): void {
    if (this.size === this.cells.length) {
      const cap = this.size * 2;
      const cells = new Int32Array(cap);
      cells.set(this.cells);
      this.cells = cells;
      const keys = new Float64Array(cap);
      keys.set(this.keys);
      this.keys = keys;
      const next = new Int32Array(cap);
      next.set(this.next);
      this.next = next;
    }
    // ceny i šířka jsou násobky kvanta – podíl na hranici přihrádky vyjde přesně
    const b = Math.floor(key / this.width);
    if (b >= this.heads.length) {
      let length = this.heads.length;
      while (length <= b) length *= 2;
      const heads = new Int32Array(length).fill(-1);
      heads.set(this.heads);
      this.heads = heads;
    }
    this.cells[this.size] = cell;
    this.keys[this.size] = key;
    this.next[this.size] = this.heads[b]!;
    this.heads[b] = this.size++;
    if (b > this.last) this.last = b;
  }

  /** Vyjme záznam z přihrádky `b` (prázdná −1). */
  take(b: number): number {
    const e = this.heads[b]!;
    if (e >= 0) this.heads[b] = this.next[e]!;
    return e;
  }

  cell(e: number): number {
    return this.cells[e]!;
  }

  key(e: number): number {
    return this.keys[e]!;
  }
}

/**
 * `lastLegMap` bez paměti. Cena kroku přesně jako `stepCostBetween` (průměr cen buněk × délka
 * kroku × velikost buňky, po kvantech) – rozepsaná ve smyčce. Místo haldy přihrádky podle ceny
 * (`LegBuckets`): součty kroků jsou přesné, takže cena buňky nezávisí na pořadí hledání, předchůdce
 * je ze stejně drahých ten s nižším indexem a napojení se vezme od předchůdce z dřívější přihrádky –
 * výsledek je týž jako s haldou.
 */
function computeLastLegMap(grid: Grid, network: Uint8Array): LastLegMap {
  const w = grid.width;
  const h = grid.height;
  const all = w * h;
  const base = grid.base;
  const cellM = grid.cellM;
  const cost = new Float64Array(all).fill(Infinity);
  const toward = new Int8Array(all).fill(LEG_UNREACHABLE);
  const attach = new Int32Array(all).fill(-1);
  const parent = new Int32Array(all).fill(-1);
  // posun indexu k sousedovi a délka kroku – úhlopříčka jako `stepCostBetween` (rozdíl indexů
  // není 1 ani šířka mřížky)
  const offset = new Int32Array(8);
  const factor = new Float64Array(8);
  for (let k = 0; k < 8; k++) {
    offset[k] = DJ[k]! * w + DI[k]!;
    const d = Math.abs(offset[k]!);
    factor[k] = d !== 1 && d !== w ? SQRT2 : 1;
  }
  // nejlevnější krok: průměr dvou cen je aspoň nejnižší cena, délka aspoň buňka (zaokrouhlení je
  // monotónní) – aspoň jedno kvantum
  let cheapest = Infinity;
  for (let c = 0; c < all; c++) if (base[c]! < cheapest) cheapest = base[c]!;
  const buckets = new LegBuckets(cheapest === Infinity ? 1 : quantizedStep(cheapest * cellM));
  for (let c = 0; c < all; c++) {
    if (network[c] !== 1 || base[c] === Infinity) continue;
    cost[c] = 0;
    toward[c] = LEG_NETWORK;
    attach[c] = c;
    buckets.push(c, 0);
  }
  for (let b = 0; b <= buckets.last; b++) {
    for (let e = buckets.take(b); e >= 0; e = buckets.take(b)) {
      const c = buckets.cell(e);
      const d = buckets.key(e);
      if (d > cost[c]!) continue;
      // kroky jsou kladné – předchůdce vybrané buňky se už nezmění a jeho napojení je hotové
      const p = parent[c]!;
      if (p >= 0) attach[c] = attach[p]!;
      const i = c % w;
      const j = (c - i) / w;
      const bc = base[c]!;
      for (let k = 0; k < 8; k++) {
        const di = DI[k]!;
        const dj = DJ[k]!;
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
        const n = c + offset[k]!;
        const bn = base[n]!;
        if (bn === Infinity) continue;
        if (di !== 0 && dj !== 0 && (base[c + di] === Infinity || base[c + dj * w] === Infinity)) {
          continue;
        }
        const nd = d + quantizedStep(((bc + bn) / 2) * factor[k]! * cellM);
        const was = cost[n]!;
        if (nd < was || (nd === was && c < parent[n]!)) {
          // remíza – stejně drazí předchůdci se rozbalí dřív než buňka (v dřívější přihrádce)
          if (nd < was) buckets.push(n, nd);
          cost[n] = nd;
          parent[n] = c;
          toward[n] = OPPOSITE[k]!;
        }
      }
    }
  }
  return { grid, cost, toward, attach };
}

/**
 * Nejbližší bod osy živé cesty (`roads` bez opuštěných) k bodu (`x`, `z`): vzdálenost po
 * úsečkách osy, při shodě nižší `id` cesty (v cestě první úsek). Bez živé cesty null.
 */
export function nearestRoadAttach(
  roads: readonly NetworkRoad[],
  x: number,
  z: number,
): RoadAttach | null {
  // nejbližší dosud – Infinity = žádná živá cesta
  const best = { id: 0, along: 0, x: 0, z: 0, d: Infinity };
  const consider = (id: number, along: number, px: number, pz: number): void => {
    const d = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d < best.d || (d === best.d && id < best.id)) {
      best.id = id;
      best.along = along;
      best.x = px;
      best.z = pz;
      best.d = d;
    }
  };
  for (const road of roads) {
    if (road.abandoned) continue;
    const pts = road.points;
    if (pts.length === 1) consider(road.id, 0, pts[0]!.x, pts[0]!.z);
    let along = 0;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1]!;
      const b = pts[k]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz;
      const dot = (x - a.x) * dx + (z - a.z) * dz;
      const t = len2 > 0 ? Math.min(1, Math.max(0, dot / len2)) : 0;
      // délka úseku jako v grafu chůze (`walkGraph`) – `along` sedí s osou grafu
      const length = length2(dx, dz);
      // konce úsečky přesně jako body osy (ne a + 1 × (b − a))
      if (t === 0) consider(road.id, along, a.x, a.z);
      else if (t === 1) consider(road.id, along + length, b.x, b.z);
      else consider(road.id, along + t * length, a.x + t * dx, a.z + t * dz);
      along += length;
    }
  }
  return best.d === Infinity ? null : { roadId: best.id, along: best.along, x: best.x, z: best.z };
}

/**
 * Poslední kus k cíli z buněk `cells` (building-paths.md – pravidlo 6; pole, sad a vinice jako
 * celek – paths.md, Stálé trasy, pravidlo 2): buňka s nejmenší cenou (remíza nižší index), buňky
 * po `toward` až k síti a napojení = nejbližší bod osy živé cesty ke středu buňky sítě, kam kus
 * dojde (`nearestRoadAttach`). Nedosažitelný cíl (nebo bez živé cesty) null. `attachAt` – paměť
 * napojení po buňkách sítě pro mnoho cílů nad touž mapou a cestami (jen zrychlení – volající ji
 * drží, jen dokud se cesty nemění; napojení z ní je sdílený objekt, nic v něm neměnit).
 */
export function lastLegOf(
  map: LastLegMap,
  roads: readonly NetworkRoad[],
  cells: readonly number[],
  attachAt?: Map<number, RoadAttach | null>,
): LastLeg | null {
  const { grid, cost, toward } = map;
  const all = cost.length;
  let from = -1;
  for (const c of cells) {
    if (c < 0 || c >= all || cost[c]! === Infinity) continue;
    if (from < 0 || cost[c]! < cost[from]! || (cost[c]! === cost[from]! && c < from)) from = c;
  }
  if (from < 0) return null;
  const path = [from];
  let c = from;
  while (toward[c]! >= 0) {
    const [di, dj] = NEIGHBOURS_8[toward[c]!]!;
    c += dj * grid.width + di;
    path.push(c);
  }
  let attach = attachAt?.get(c);
  if (attach === undefined) {
    attach = nearestRoadAttach(roads, cellX(grid, c), cellZ(grid, c));
    attachAt?.set(c, attach);
  }
  if (!attach) return null;
  return { from, cells: path, costM: cost[from]!, attach };
}

// --- směry posledních kusů pro scénu (building-paths.md – pravidlo 7, plán Úloha 12) ---------

/** Znaky base64 (RFC 4648) – kódování mapy pro prohlížeč bez závislosti na prostředí. */
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Symbol buňky v kódování: směr 0–7, buňka sítě 8, nedosažitelná 9. */
function legSymbol(toward: number): number {
  return toward >= 0 ? toward : toward === LEG_NETWORK ? 8 : 9;
}

/** Bajty do base64 (s doplněním `=`). */
function toBase64(bytes: readonly number[]): string {
  let out = '';
  for (let k = 0; k < bytes.length; k += 3) {
    const a = bytes[k]!;
    const b = bytes[k + 1] ?? 0;
    const c = bytes[k + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    out += BASE64[(n >> 18) & 63]! + BASE64[(n >> 12) & 63]!;
    out += k + 1 < bytes.length ? BASE64[(n >> 6) & 63]! : '=';
    out += k + 2 < bytes.length ? BASE64[n & 63]! : '=';
  }
  return out;
}

/** Base64 do bajtů; jiné znaky nebo délka null. */
function fromBase64(text: string): Uint8Array | null {
  if (text.length % 4 !== 0) return null;
  const pad = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - pad);
  let o = 0;
  for (let k = 0; k < text.length; k += 4) {
    let n = 0;
    for (let i = 0; i < 4; i++) {
      const ch = text[k + i]!;
      const v = ch === '=' && k + 4 === text.length && i >= 4 - pad ? 0 : BASE64.indexOf(ch);
      if (v < 0) return null;
      n = (n << 6) | v;
    }
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/**
 * Směry posledních kusů mapy pro prohlížeč (building-paths.md – pravidlo 7: postavy ve scéně po
 * síti a posledním kusem; mapu počítá server, prohlížeč z ní jen skládá trasu): buňky okna po
 * řádcích, symbol buňky 4 bity (směr 0–7 v `NEIGHBOURS_8`, síť 8, nedosažitelná 9), opakování
 * zkrácená – bajt = symbol × 16 + (délka − 1) pro 1–15 opakování, nižší půlka 15 = 16 a víc
 * (zbytek délky − 16 v dalších bajtech po 7 bitech, nejvyšší bit = pokračuje); base64.
 */
export function encodeLegField(map: Pick<LastLegMap, 'toward'>): string {
  const { toward } = map;
  const bytes: number[] = [];
  let k = 0;
  while (k < toward.length) {
    const s = legSymbol(toward[k]!);
    let run = 1;
    while (k + run < toward.length && legSymbol(toward[k + run]!) === s) run++;
    k += run;
    if (run < 16) {
      bytes.push((s << 4) | (run - 1));
      continue;
    }
    bytes.push((s << 4) | 15);
    let rest = run - 16;
    while (rest >= 128) {
      bytes.push((rest & 127) | 128);
      rest = Math.floor(rest / 128);
    }
    bytes.push(rest);
  }
  return toBase64(bytes);
}

/**
 * Směry posledních kusů z `encodeLegField` pro `cells` buněk okna (`LastLegMap.toward` – směr
 * 0–7, `LEG_NETWORK`, `LEG_UNREACHABLE`); poškozený údaj nebo jiný počet buněk null.
 */
export function decodeLegField(field: string, cells: number): Int8Array | null {
  const bytes = fromBase64(field);
  if (!bytes) return null;
  const toward = new Int8Array(cells);
  let c = 0;
  let k = 0;
  while (k < bytes.length) {
    const b = bytes[k++]!;
    const s = b >> 4;
    if (s > 9) return null;
    let run = (b & 15) + 1;
    if (run === 16) {
      let rest = 0;
      let scale = 1;
      for (;;) {
        if (k >= bytes.length) return null;
        const v = bytes[k++]!;
        rest += (v & 127) * scale;
        scale *= 128;
        if (v < 128) break;
      }
      run = 16 + rest;
    }
    if (c + run > cells) return null;
    toward.fill(s < 8 ? s : s === 8 ? LEG_NETWORK : LEG_UNREACHABLE, c, c + run);
    c += run;
  }
  return c === cells ? toward : null;
}

/**
 * Buňky posledního kusu z buňky `from` po směrech `toward` (mřížka šířky `width`) až k buňce sítě
 * (první `from`, poslední buňka sítě – jako `LastLeg.cells`); nedosažitelná buňka, buňka mimo okno
 * nebo poškozené směry null.
 */
export function legCells(toward: Int8Array, width: number, from: number): number[] | null {
  if (from < 0 || from >= toward.length) return null;
  const path = [from];
  let c = from;
  while (toward[c]! >= 0) {
    const [di, dj] = NEIGHBOURS_8[toward[c]!]!;
    const i = (c % width) + di;
    c += dj * width + di;
    if (i < 0 || i >= width || c < 0 || c >= toward.length || path.length > toward.length) {
      return null;
    }
    path.push(c);
  }
  return toward[c] === LEG_NETWORK ? path : null;
}
