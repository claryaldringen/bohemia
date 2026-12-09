import { deflateSync } from 'node:zlib';
import { worldDrainage, worldMask, type CellRect } from '@bohemia/game';

// Reliéf vývojové mapy světa (Martin 9. 12. 2026: „A nebo by stačilo jen barevné odlišení, prostě
// aby ta mapa vypadala alespoň trochu plasticky“): výšková barva jako školní mapa a stínování od
// severozápadu. Výška vnitřku = výška odvodnění kostry (`WorldDrainage.height` – nejlevnější cesta
// k průlomu), barva podle kvantilu výšky; hory nad vnitřkem stoupají od kraje kotliny ven a mají
// vždy nejtmavší barvy. Mimo vnitřek a hory průhledno. Políčko = pixel; jen server (PNG přes zlib).

/** Barvy nížin → vrchovin vnitřku podle kvantilu výšky (0 = nejníž) – zelená, žlutá, hnědá. */
const LOWLAND_STOPS: readonly (readonly [q: number, rgb: readonly [number, number, number]])[] = [
  [0, [104, 166, 88]],
  [0.25, [160, 201, 116]],
  [0.5, [226, 222, 148]],
  [0.72, [222, 190, 124]],
  [0.88, [196, 152, 98]],
  [1, [166, 118, 76]],
];
/** Barvy hor podle vzdálenosti od kraje kotliny (1. pás, 2., 3. a dál) – tmavě hnědá → šedá. */
const MOUNTAIN_RGB: readonly (readonly [number, number, number])[] = [
  [134, 104, 80],
  [116, 102, 92],
  [98, 92, 88],
  [84, 80, 78],
];
/** O kolik stoupnou hory na každou mapu od kraje kotliny (v jednotkách výšky odvodnění). */
const MOUNTAIN_RISE = 30;
/**
 * Převýšení pro stínování – výška odvodnění na sklon (cena mapy 1–16 = mírný svah; 0,12 · 6/16
 * od doladění kostry – dřív cena 1–6).
 */
const SHADE_EXAGGERATION = 0.045;
/** Síla stínování (0 = žádné) a meze násobku jasu – jemné, ať barvy zůstanou čitelné. */
const SHADE_STRENGTH = 0.4;
const SHADE_MIN = 0.8;
const SHADE_MAX = 1.12;
/**
 * Vyhlazení výšky (poloměr okna v mapách, počet průchodů) – výška odvodnění roste po 4-sousedech,
 * bez vyhlazení by stínování ukázalo pruhy podél os mřížky.
 */
const SMOOTH_RADIUS = 2;
const SMOOTH_PASSES = 2;

export interface WorldRelief {
  /** Obdélník políček obrázku – vnitřek i hory (`WorldMask.outer`). */
  readonly rect: CellRect;
  readonly width: number;
  readonly height: number;
  /** RGBA po řádcích od severu (řádek 0 = `rect.maxY`, sloupec 0 = `rect.minX`); venku průhledno. */
  readonly rgba: Uint8Array;
}

/** Barva kvantilu `q` v [0, 1] – lineárně mezi zastávkami `LOWLAND_STOPS`. */
function lowlandColor(q: number): readonly [number, number, number] {
  for (let s = 1; s < LOWLAND_STOPS.length; s++) {
    const [q1, c1] = LOWLAND_STOPS[s]!;
    if (q > q1 && s < LOWLAND_STOPS.length - 1) continue;
    const [q0, c0] = LOWLAND_STOPS[s - 1]!;
    const t = Math.min(1, Math.max(0, (q - q0) / (q1 - q0)));
    return [0, 1, 2].map((k) => c0[k]! + (c1[k]! - c0[k]!) * t) as [number, number, number];
  }
  return LOWLAND_STOPS[0]![1];
}

/** Počet prvků seřazeného pole menších než `v` (`strict`), nebo nejvýš `v`. */
function lowerBound(sorted: Float64Array, v: number, strict: boolean): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < v || (!strict && sorted[mid] === v)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Klouzavý průměr výšky v okně ±`SMOOTH_RADIUS` po řádcích a pak po sloupcích – jen přes políčka
 * vnitřku a hor (`kind` ≠ 0), venku zůstane 0.
 */
function smooth(z: Float64Array, kind: Uint8Array, width: number, height: number): Float64Array {
  let cur = z;
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    for (const [len, lines, step, lineStep] of [
      [width, height, 1, width],
      [height, width, width, 1],
    ] as const) {
      const next = new Float64Array(cur.length);
      for (let line = 0; line < lines; line++) {
        for (let a = 0; a < len; a++) {
          const i = line * lineStep + a * step;
          if (kind[i] === 0) continue;
          let sum = 0;
          let n = 0;
          for (
            let b = Math.max(0, a - SMOOTH_RADIUS);
            b <= Math.min(len - 1, a + SMOOTH_RADIUS);
            b++
          ) {
            const j = line * lineStep + b * step;
            if (kind[j] === 0) continue;
            sum += cur[j]!;
            n++;
          }
          next[i] = sum / n;
        }
      }
      cur = next;
    }
  }
  return cur;
}

/** Spočítá reliéf světa seedu – čistá funkce seedu (bez mezipaměti; drží ji `worldMapDrawing`). */
export function worldRelief(worldSeed: number): WorldRelief {
  const mask = worldMask(worldSeed);
  const drainage = worldDrainage(worldSeed);
  const rect = mask.outer;
  const width = rect.maxX - rect.minX + 1;
  const height = rect.maxY - rect.minY + 1;
  const count = width * height;
  // index pixelu: řádek od severu, sloupec od západu
  const xOf = (i: number): number => (i % width) + rect.minX;
  const yOf = (i: number): number => rect.maxY - Math.floor(i / width);
  const indexOf = (x: number, y: number): number =>
    x < rect.minX || x > rect.maxX || y < rect.minY || y > rect.maxY
      ? -1
      : (rect.maxY - y) * width + (x - rect.minX);

  // druh políčka (0 venku, 1 hora, 2 vnitřek), výška a vzdálenost hor od kraje kotliny
  const kind = new Uint8Array(count);
  const z = new Float64Array(count);
  const depth = new Uint8Array(count);
  const queue = new Int32Array(count);
  let tail = 0;
  const interior: number[] = [];
  for (let i = 0; i < count; i++) {
    const cell = { x: xOf(i), y: yOf(i) };
    if (mask.inside(cell)) {
      kind[i] = 2;
      z[i] = Math.max(0, drainage.height(cell));
      interior.push(i);
      queue[tail++] = i;
    } else if (mask.mountain(cell)) {
      kind[i] = 1;
    }
  }
  // hory: BFS od vnitřku, každá mapa dál od kotliny o `MOUNTAIN_RISE` výš než ta, odkud se přišlo
  for (let head = 0; head < tail; head++) {
    const i = queue[head]!;
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ] as const) {
      const j = indexOf(xOf(i) + dx, yOf(i) + dy);
      if (j < 0 || kind[j] !== 1 || depth[j] !== 0) continue;
      depth[j] = kind[i] === 2 ? 1 : depth[i]! + 1;
      z[j] = z[i]! + MOUNTAIN_RISE;
      queue[tail++] = j;
    }
  }

  const zs = smooth(z, kind, width, height);
  const sorted = Float64Array.from(interior.map((i) => zs[i]!)).sort();
  const n = Math.max(1, sorted.length);
  const rgba = new Uint8Array(count * 4);
  // světlo od severozápadu, 45° nad obzorem (x na východ, y na sever, z nahoru)
  const lx = -0.5;
  const ly = 0.5;
  const lz = Math.SQRT1_2;
  for (let i = 0; i < count; i++) {
    if (kind[i] === 0) continue;
    const x = xOf(i);
    const y = yOf(i);
    let rgb: readonly [number, number, number];
    if (kind[i] === 2) {
      // kvantil výšky – remízy uprostřed svého rozsahu
      const h = zs[i]!;
      const q = (lowerBound(sorted, h, true) + lowerBound(sorted, h, false)) / (2 * n);
      rgb = lowlandColor(q);
    } else {
      rgb = MOUNTAIN_RGB[Math.min(MOUNTAIN_RGB.length, depth[i]!) - 1] ?? MOUNTAIN_RGB[0]!;
    }
    // sklon ze sousedních výšek (venku = výška políčka samého)
    const at = (dx: number, dy: number): number => {
      const j = indexOf(x + dx, y + dy);
      return j < 0 || kind[j] === 0 ? zs[i]! : zs[j]!;
    };
    const gx = ((at(1, 0) - at(-1, 0)) / 2) * SHADE_EXAGGERATION;
    const gy = ((at(0, 1) - at(0, -1)) / 2) * SHADE_EXAGGERATION;
    const lambert = (-gx * lx - gy * ly + lz) / Math.sqrt(gx * gx + gy * gy + 1);
    const shade = Math.min(SHADE_MAX, Math.max(SHADE_MIN, 1 + (lambert / lz - 1) * SHADE_STRENGTH));
    const o = i * 4;
    for (let k = 0; k < 3; k++) rgba[o + k] = Math.min(255, Math.round(rgb[k]! * shade));
    rgba[o + 3] = 255;
  }
  return { rect, width, height, rgba };
}

/** Tabulka CRC-32 pro bloky PNG. */
const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** PNG (RGBA, 8 bitů) z pixelů po řádcích; řádky s filtrem Sub (plynulé barvy se lépe zhustí). */
export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let r = 0; r < height; r++) {
    const o = r * (stride + 1);
    raw[o] = 1;
    for (let b = 0; b < stride; b++) {
      const v = rgba[r * stride + b]!;
      const left = b >= 4 ? rgba[r * stride + b - 4]! : 0;
      raw[o + 1 + b] = (v - left) & 0xff;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bitů na kanál
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}
