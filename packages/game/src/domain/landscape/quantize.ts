import type { Landscape, StreamPoint } from './types';

/**
 * Krajina s přesností, jakou dostane prohlížeč (výšky na centimetry ve Float32, osa potoka (i přítoku) ve
 * Float32 i s výškami stěn u potoka – viz `apps/web/lib/landscape-transfer.ts`; osa řeky
 * prémiových krajin i osy řek kostry stejně, výřez kostry beze změny). Vrstvy, které počítá
 * server i prohlížeč (překážky, prvky prémiových typů, stezka kostry), vycházejí z ní – oba tak
 * počítají ze stejných čísel. Opakované použití nic nemění.
 */
export function transferPrecision(l: Landscape): Landscape {
  return {
    ...l,
    heights: transferHeights(l.heights),
    stream: transferLine(l.stream),
    ...(l.tributary ? { tributary: transferLine(l.tributary) } : {}),
    ...(l.river ? { river: transferLine(l.river) } : {}),
    ...(l.rivers ? { rivers: l.rivers.map(transferLine) } : {}),
  };
}

/** Krajiny s přesností prohlížeče podle objektu krajiny (`browserPrecision`). */
const browserLandscapes = new WeakMap<Landscape, Landscape>();

/**
 * `transferPrecision` s mezipamětí podle objektu krajiny: kontroly, které počítá server i prohlížeč
 * (sklon pod stavbou, vozová cesta), počítají z výšek na cm – server tak neodmítne místo, které
 * prohlížeč ukázal jako dobré (prohlížeč dostane krajinu už v této přesnosti – převod je tam beze
 * změny).
 */
export function browserPrecision(landscape: Landscape): Landscape {
  let out = browserLandscapes.get(landscape);
  if (!out) {
    out = transferPrecision(landscape);
    browserLandscapes.set(landscape, out);
    browserLandscapes.set(out, out);
  }
  return out;
}

/** Osa toku (potok, řeka) ve Float32 – i s výškami stěn u toku, když je má. */
function transferLine(line: readonly StreamPoint[]): StreamPoint[] {
  return line.map((p): StreamPoint => {
    const point = {
      x: Math.fround(p.x),
      y: Math.fround(p.y),
      halfWidthLeft: Math.fround(p.halfWidthLeft),
      halfWidthRight: Math.fround(p.halfWidthRight),
      level: Math.fround(p.level),
      shallow: p.shallow,
    };
    // Výšky stěn u potoka (terén 2) jdou také ve Float32.
    return p.bankLeft === undefined
      ? point
      : {
          ...point,
          bankLeft: Math.fround(p.bankLeft),
          bankRight: Math.fround(p.bankRight ?? 0),
        };
  });
}

/** Výšky s přesností prohlížeče – na centimetry ve Float32 (`transferPrecision`). */
export function transferHeights(heights: Float32Array): Float32Array {
  const rounded = new Float32Array(heights.length);
  for (let i = 0; i < rounded.length; i++) rounded[i] = Math.round(heights[i]! * 100) / 100;
  return rounded;
}
