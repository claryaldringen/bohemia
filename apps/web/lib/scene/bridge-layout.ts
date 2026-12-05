import { addBox } from './premium-sites-layout';
import type { ColoredGeometry, HeightFn } from './ore-site-layout';
import type { SceneBridge } from '../village-view';

// Most ve scéně (bridges.md; plán Mosty, mýto a karavany – Úloha 16): dřevěný – mostovka z prken
// na nosnících, dvojice pilot po ≈ 4 m a zábradlí; kamenný – pilíře, klenby (výplň mezi obloukem
// a mostovkou po plátcích) a zdi parapetu. Čisté funkce bez Babylonu (testy), kreslí
// `BridgeRenderer`. Rozestavěný most roste po fázích podle `progress`, zaniklý zbyde jako pahýly
// pilot (spálený ohořelé, stržený a smytý hnědé, kamenný jen nízké pilíře). Mostovka leží nejméně
// `BRIDGE_CLEARANCE_M` nad hladinou, ať pod ní proplouvá člun (návrh Clauda – jen scéna).

type Rgb = readonly [number, number, number];

/** Barvy mostu (RGB 0–1). */
const WOOD = {
  plank: [0.46, 0.36, 0.25],
  post: [0.33, 0.25, 0.17],
  beam: [0.4, 0.3, 0.2],
  rail: [0.5, 0.4, 0.28],
  burned: [0.11, 0.1, 0.09],
} as const satisfies Record<string, Rgb>;
const STONE = {
  deck: [0.58, 0.56, 0.51],
  parapet: [0.66, 0.64, 0.59],
  arch: [0.52, 0.5, 0.46],
  pier: [0.47, 0.45, 0.42],
} as const satisfies Record<string, Rgb>;

/** Mostovka nad hladinou (m) – člun pod ní proplouvá (návrh Clauda, jen scéna). */
export const BRIDGE_CLEARANCE_M = 1.5;
/** Šířka mostovky (m) – jako `WOODEN_BRIDGE.widthM`. */
export const BRIDGE_DECK_WIDTH_M = 4;
/** Vzdálenost řad pilot dřevěného mostu (m). */
const PILE_SPACING_M = 4;
/** Rozpětí jedné klenby kamenného mostu (m). */
const ARCH_SPAN_M = 8;
/** Délka pilíře podél mostu (m). */
const PIER_LENGTH_M = 1.6;
/** Hranice průběhu stavby, od které je vidět nosníky / klenby a mostovka. */
export const BRIDGE_BEAMS_FROM = 1 / 3;
export const BRIDGE_DECK_FROM = 2 / 3;
/** Zábradlí a parapet přibudou na konci stavby. */
const BRIDGE_RAILS_FROM = 0.9;

/** Co je z mostu vidět podle průběhu stavby. */
export interface BridgeStage {
  /** Piloty (dřevěný) / pilíře (kamenný). */
  posts: boolean;
  /** Nosníky (dřevěný) / klenby (kamenný). */
  beams: boolean;
  deck: boolean;
  rails: boolean;
}

/** Fáze stavby: piloty → nosníky či klenby → mostovka → zábradlí; hotový most má vše. */
export function bridgeStage(bridge: Pick<SceneBridge, 'built' | 'progress'>): BridgeStage {
  if (bridge.built) return { posts: true, beams: true, deck: true, rails: true };
  return {
    posts: true,
    beams: bridge.progress >= BRIDGE_BEAMS_FROM,
    deck: bridge.progress >= BRIDGE_DECK_FROM,
    rails: bridge.progress >= BRIDGE_RAILS_FROM,
  };
}

/** Řady pilot dřevěného mostu délky `lengthM` (m) – po ≈ 4 m, nejméně dvě (opěry). */
export function bridgePileRows(lengthM: number): number {
  return Math.max(2, Math.ceil(lengthM / PILE_SPACING_M) + 1);
}

/** Oblouky kamenného mostu délky `lengthM` (m) – jeden na ≈ 8 m rozpětí, nejméně jeden. */
export function bridgeArchCount(lengthM: number): number {
  return Math.max(1, Math.ceil(lengthM / ARCH_SPAN_M));
}

/** Délka osy mostu ve scéně (m). */
export function bridgeSpanM(bridge: Pick<SceneBridge, 'ends'>): number {
  const [a, b] = bridge.ends;
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Klíč mostů pro porovnání – překreslí se, jen když se změní, co je vidět. */
export function bridgesKey(bridges: readonly SceneBridge[]): string {
  return bridges
    .map((b) => {
      const stage = bridgeStage(b);
      return [
        b.id,
        b.kind,
        b.ends[0][0],
        b.ends[0][1],
        b.ends[1][0],
        b.ends[1][1],
        stage.beams ? 1 : 0,
        stage.deck ? 1 : 0,
        stage.rails ? 1 : 0,
        b.gone ?? '',
        b.demolition === undefined ? 0 : 1,
      ].join(',');
    })
    .join(';');
}

/** Svislý profil mostovky: výška vrchu mostovky ve zlomku `t` (0–1) osy. */
export interface BridgeProfile {
  /** Výška vrchu mostovky (m ve scéně) ve zlomku osy. */
  at(t: number): number;
  /** Hladina vody pod mostem (m ve scéně). */
  level: number;
  /** Nejnižší bod terénu pod osou (m ve scéně) – dno koryta. */
  bed: number;
}

/**
 * Profil mostovky: na obou koncích v terénu, uprostřed nejméně `BRIDGE_CLEARANCE_M` nad hladinou
 * (parabola mezi konci). Hladina je větší z hladiny řeky u středu (`waterY`) a dna pod osou.
 */
export function bridgeProfile(
  bridge: Pick<SceneBridge, 'ends'>,
  height: HeightFn,
  waterY: (x: number, z: number) => number,
): BridgeProfile {
  const [a, b] = bridge.ends;
  const mx = (a[0] + b[0]) / 2;
  const mz = (a[1] + b[1]) / 2;
  let bed = Infinity;
  const samples = 12;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    bed = Math.min(bed, height(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
  }
  const level = Math.max(waterY(mx, mz), bed);
  const hA = height(a[0], a[1]) + 0.05;
  const hB = height(b[0], b[1]) + 0.05;
  const crown = Math.max((hA + hB) / 2, level + BRIDGE_CLEARANCE_M);
  const hump = crown - (hA + hB) / 2;
  return {
    at: (t) => hA + (hB - hA) * t + hump * 4 * t * (1 - t),
    level,
    bed,
  };
}

/** Nosník šířky `width` a tloušťky `thickness` od bodu `a` k `b` ([x, y, z], y = horní plocha). */
function addSlab(
  out: ColoredGeometry,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  width: number,
  thickness: number,
  color: Rgb,
): void {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dz) || 1;
  const px = (dz / len) * (width / 2);
  const pz = (-dx / len) * (width / 2);
  const base = out.positions.length / 3;
  // vrcholy po čtveřicích (levá horní, pravá horní, levá dolní, pravá dolní) – začátek, konec
  for (const p of [a, b]) {
    out.positions.push(
      p[0] - px,
      p[1],
      p[2] - pz,
      p[0] + px,
      p[1],
      p[2] + pz,
      p[0] - px,
      p[1] - thickness,
      p[2] - pz,
      p[0] + px,
      p[1] - thickness,
      p[2] + pz,
    );
    out.colors.push(...color, ...color, ...color, ...color);
  }
  // vrcholy: 0–3 začátek (LH, PH, LD, PD), 4–7 konec
  for (const [i0, i1, i2, i3] of [
    [0, 1, 5, 4], // horní plocha
    [2, 6, 7, 3], // spodní plocha
    [0, 4, 6, 2], // levý bok
    [1, 3, 7, 5], // pravý bok
    [0, 2, 3, 1], // čelo na začátku
    [4, 5, 7, 6], // čelo na konci
  ] as const) {
    out.indices.push(base + i0, base + i1, base + i2, base + i0, base + i2, base + i3);
  }
}

/** Čtyřboký sloup (pilota, kůl zábradlí) od `bottom` po `top`. */
function addPost(
  out: ColoredGeometry,
  x: number,
  z: number,
  bottom: number,
  top: number,
  size: number,
  color: Rgb,
): void {
  addBox(out, x, (bottom + top) / 2, z, size, Math.max(0.05, top - bottom), size, 0, color);
}

interface Frame {
  a: readonly [number, number];
  /** Jednotkový směr osy. */
  dx: number;
  dz: number;
  /** Jednotková kolmice (doleva od směru). */
  px: number;
  pz: number;
  length: number;
}

function frameOf(bridge: Pick<SceneBridge, 'ends'>): Frame {
  const [a, b] = bridge.ends;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const dx = (b[0] - a[0]) / length;
  const dz = (b[1] - a[1]) / length;
  return { a, dx, dz, px: dz, pz: -dx, length };
}

function pointAt(f: Frame, t: number, side = 0): [number, number] {
  return [f.a[0] + f.dx * f.length * t + f.px * side, f.a[1] + f.dz * f.length * t + f.pz * side];
}

/** Dřevěný most: piloty, nosníky, prkna a zábradlí podle fáze stavby. */
function woodBridge(
  out: ColoredGeometry,
  bridge: SceneBridge,
  f: Frame,
  profile: BridgeProfile,
  height: HeightFn,
): void {
  const stage = bridgeStage(bridge);
  const rows = bridgePileRows(f.length);
  const half = BRIDGE_DECK_WIDTH_M / 2;
  const angle = Math.atan2(f.dx, f.dz);
  if (stage.posts) {
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      for (const side of [-1, 1]) {
        const [x, z] = pointAt(f, t, side * (half - 0.35));
        const bottom = Math.min(height(x, z), profile.level) - 0.6;
        addPost(out, x, z, bottom, profile.at(t) - 0.2, 0.28, WOOD.post);
      }
    }
  }
  if (stage.beams) {
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const [x, z] = pointAt(f, t);
      addBox(out, x, profile.at(t) - 0.3, z, BRIDGE_DECK_WIDTH_M, 0.16, 0.3, angle, WOOD.beam);
    }
    // podélné nosníky pod mostovkou
    const segs = Math.max(2, Math.ceil(f.length / 1.5));
    for (const side of [-1, 1]) {
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const [x0, z0] = pointAt(f, t0, side * (half - 0.6));
        const [x1, z1] = pointAt(f, t1, side * (half - 0.6));
        addSlab(
          out,
          [x0, profile.at(t0) - 0.2, z0],
          [x1, profile.at(t1) - 0.2, z1],
          0.2,
          0.2,
          WOOD.beam,
        );
      }
    }
  }
  const segs = Math.max(2, Math.ceil(f.length / 1.5));
  if (stage.deck) {
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const [x0, z0] = pointAt(f, t0);
      const [x1, z1] = pointAt(f, t1);
      addSlab(
        out,
        [x0, profile.at(t0), z0],
        [x1, profile.at(t1), z1],
        BRIDGE_DECK_WIDTH_M,
        0.14,
        WOOD.plank,
      );
    }
  }
  if (stage.rails && stage.deck) {
    for (const side of [-1, 1]) {
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const [x, z] = pointAt(f, t, side * (half - 0.1));
        if (s % 2 === 0) addPost(out, x, z, profile.at(t), profile.at(t) + 1, 0.12, WOOD.post);
      }
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const [x0, z0] = pointAt(f, t0, side * (half - 0.1));
        const [x1, z1] = pointAt(f, t1, side * (half - 0.1));
        addSlab(
          out,
          [x0, profile.at(t0) + 1, z0],
          [x1, profile.at(t1) + 1, z1],
          0.1,
          0.1,
          WOOD.rail,
        );
      }
    }
  }
}

/** Kamenný most: pilíře, klenby (výplň nad obloukem), mostovka a parapet podle fáze stavby. */
function stoneBridge(
  out: ColoredGeometry,
  bridge: SceneBridge,
  f: Frame,
  profile: BridgeProfile,
  height: HeightFn,
): void {
  const stage = bridgeStage(bridge);
  const arches = bridgeArchCount(f.length);
  const half = BRIDGE_DECK_WIDTH_M / 2;
  const angle = Math.atan2(f.dx, f.dz);
  const deckThick = 0.6;
  const pierHalfT = PIER_LENGTH_M / 2 / f.length;
  if (stage.posts) {
    for (let k = 0; k <= arches; k++) {
      const t = k / arches;
      const [x, z] = pointAt(f, t);
      const bottom = Math.min(height(x, z), profile.level) - 0.8;
      const top = profile.at(t) - deckThick;
      addBox(
        out,
        x,
        (bottom + top) / 2,
        z,
        BRIDGE_DECK_WIDTH_M + 0.4,
        Math.max(0.2, top - bottom),
        PIER_LENGTH_M,
        angle,
        STONE.pier,
      );
    }
  }
  const slice = 0.6;
  if (stage.beams) {
    for (let k = 0; k < arches; k++) {
      const t0 = k / arches + pierHalfT;
      const t1 = (k + 1) / arches - pierHalfT;
      const span = (t1 - t0) * f.length;
      const spring = profile.level + 0.2;
      const tMid = (k + 0.5) / arches;
      const rise = Math.max(0.3, Math.min(span / 2, profile.at(tMid) - deckThick - spring - 0.4));
      const n = Math.max(2, Math.ceil(span / slice));
      for (let i = 0; i < n; i++) {
        const t = t0 + ((i + 0.5) / n) * (t1 - t0);
        const u = ((i + 0.5) / n) * 2 - 1;
        const archTop = spring + rise * Math.sqrt(Math.max(0, 1 - u * u));
        const deckBottom = profile.at(t) - deckThick;
        if (deckBottom - archTop < 0.05) continue;
        const [x, z] = pointAt(f, t);
        addBox(
          out,
          x,
          (archTop + deckBottom) / 2,
          z,
          BRIDGE_DECK_WIDTH_M,
          deckBottom - archTop,
          (span / n) * 1.02,
          angle,
          STONE.arch,
        );
      }
    }
  }
  const segs = Math.max(2, Math.ceil(f.length / 1.5));
  if (stage.deck) {
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const [x0, z0] = pointAt(f, t0);
      const [x1, z1] = pointAt(f, t1);
      addSlab(
        out,
        [x0, profile.at(t0), z0],
        [x1, profile.at(t1), z1],
        BRIDGE_DECK_WIDTH_M,
        deckThick,
        STONE.deck,
      );
    }
  }
  if (stage.rails && stage.deck) {
    for (const side of [-1, 1]) {
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const [x0, z0] = pointAt(f, t0, side * (half - 0.2));
        const [x1, z1] = pointAt(f, t1, side * (half - 0.2));
        addSlab(
          out,
          [x0, profile.at(t0) + 0.9, z0],
          [x1, profile.at(t1) + 0.9, z1],
          0.4,
          0.9,
          STONE.parapet,
        );
      }
    }
  }
}

/** Zbytky zaniklého mostu: pahýly pilot (dřevěný, spálený ohořelé), nízké pilíře (kamenný). */
function bridgeRemains(
  out: ColoredGeometry,
  bridge: SceneBridge,
  f: Frame,
  profile: BridgeProfile,
  height: HeightFn,
): void {
  const half = BRIDGE_DECK_WIDTH_M / 2;
  if (bridge.kind === 'stone') {
    const arches = bridgeArchCount(f.length);
    const angle = Math.atan2(f.dx, f.dz);
    for (let k = 0; k <= arches; k++) {
      const [x, z] = pointAt(f, k / arches);
      const bottom = Math.min(height(x, z), profile.level) - 0.8;
      const top = Math.max(profile.level + 0.4, height(x, z) + 0.1);
      addBox(
        out,
        x,
        (bottom + top) / 2,
        z,
        BRIDGE_DECK_WIDTH_M + 0.4,
        top - bottom,
        PIER_LENGTH_M,
        angle,
        STONE.pier,
      );
    }
    return;
  }
  const rows = bridgePileRows(f.length);
  const color = bridge.gone === 'burned' ? WOOD.burned : WOOD.post;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    for (const side of [-1, 1]) {
      const [x, z] = pointAt(f, t, side * (half - 0.35));
      const ground = height(x, z);
      const bottom = Math.min(ground, profile.level) - 0.6;
      // pahýl trčí z vody nebo z břehu; každý třetí je ulomený níž
      const top = Math.max(profile.level, ground) + (r % 3 === 1 ? 0.25 : 0.7);
      addPost(out, x, z, bottom, top, 0.28, color);
    }
  }
}

/**
 * Síť mostů: `height` je hladký terén, `waterY(x, z)` hladina vody u středu mostu (m ve scéně).
 * Zaniklý most jen zbytky, rozestavěný a hotový podle fáze stavby (`bridgeStage`).
 */
export function bridgeGeometry(
  bridges: readonly SceneBridge[],
  height: HeightFn,
  waterY: (x: number, z: number) => number,
): ColoredGeometry {
  const out: ColoredGeometry = { positions: [], colors: [], indices: [] };
  for (const bridge of bridges) {
    const f = frameOf(bridge);
    const profile = bridgeProfile(bridge, height, waterY);
    if (bridge.gone !== undefined) bridgeRemains(out, bridge, f, profile, height);
    else if (bridge.kind === 'stone') stoneBridge(out, bridge, f, profile, height);
    else woodBridge(out, bridge, f, profile, height);
  }
  return out;
}
