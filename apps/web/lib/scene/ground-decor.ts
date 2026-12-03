import { isSteepAt, type ForestField, type Landscape, type Relief } from '@bohemia/game';
import { createNoise2D } from 'simplex-noise';
import type { DecorModel, DecorPlacement } from './decor-placement';
import {
  streamStations,
  type StreamCenterline,
  type StreamSample,
  type StreamStation,
} from './stream-geometry';
import { tileAt } from './tile-at';

/**
 * Drobné ozdoby při zemi bez herní funkce (jako rákos a lekníny, `decor-placement.ts`): podrost
 * pod okrajovými stromy lesa a kamínky na březích, skalnatých místech a kolem skal. Počítají se
 * ve scéně deterministicky z krajiny – nejsou vrstva překážek, takže verze vrstev ani zlaté
 * otisky se nemění. Podrost je v samostatném meshi bez id (`group: 'floor'`), aby ho InstanceHider
 * skryl pod stavbami, poli a v pasece; kamínky jsou také bez id. Čísla hustoty a velikosti jsou
 * návrh Clauda (Martin 29. 11. 2026: podrost a kamínky po vzoru 0 A.D., podmínka změřit výkon –
 * `apps/web/scripts/measure-scenery-culling.ts`).
 */

/** Hash celočíselných souřadnic a pořadí → číslo v [0, 1). */
function hash(x: number, y: number, k: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0;
    return state / 4294967296;
  };
}

// --- Podrost pod okrajem lesa ---

/** Rozteč kandidátních míst podrostu (m) – každé se posune náhodně v rámci své buňky. */
export const UNDERSTORY_SPACING_M = 3.5;
/**
 * Pás podrostu v lemu lesa: od hranice lesa (m, kladná v lese, záporná v louce) – ≈ 4 m před
 * hranicí do louky až ≈ 4 m dovnitř, kam z herní kamery vidí pod koruny okrajových stromů. Hustota
 * (pravděpodobnost keře) roste od louky dovnitř, aby lem nevypadal jako zeď: zřídka v louce,
 * nejhustěji těsně pod stromy.
 */
export const UNDERSTORY_BANDS: readonly { from: number; to: number; chance: number }[] = [
  { from: -4, to: -2, chance: 0.12 },
  { from: -2, to: 0, chance: 0.3 },
  { from: 0, to: 2, chance: 0.55 },
  { from: 2, to: 4, chance: 0.5 },
];
/** Podrost je nízký: násobek velikosti modelu (model je velikost keře obstacles, ≈ 8 m široký). */
export const UNDERSTORY_SCALE: readonly [number, number] = [0.22, 0.4];
/** Od vody a koryta (m) – podrost nestojí v potoce. */
const UNDERSTORY_BANK_M = 1.5;

/** Modely podrostu (stejné jako keře překážek – ve scéně vlastní mesh `decor-<model>-floor`). */
export const UNDERSTORY_MODELS: readonly DecorModel[] = ['underbrush-1', 'underbrush-2'];

/**
 * Podrost v lemu lesa: nízké keříky v pásu −4 … +4 m od hranice lesa, ve shlucích
 * a mezerách (šum o velikosti ≈ 30 m), mimo vodu a mimo sráz (`isSteepAt` – holá skála jako
 * ve vrstvě překážek). Bez id – skrývá se tvarem (stavby, pole, paseky).
 */
export function understoryPlacements(
  l: Landscape,
  field: ForestField,
  stream: StreamCenterline,
): DecorPlacement[] {
  const clumps = createNoise2D(seededRandom(0xb05c));
  const half = (l.size * l.cellSizeM) / 2;
  const cells = Math.floor((l.size * l.cellSizeM) / UNDERSTORY_SPACING_M);
  const placements: DecorPlacement[] = [];
  for (let gz = 0; gz < cells; gz++) {
    for (let gx = 0; gx < cells; gx++) {
      const x = -half + (gx + hash(gx, gz, 61)) * UNDERSTORY_SPACING_M;
      const z = -half + (gz + hash(gx, gz, 62)) * UNDERSTORY_SPACING_M;
      const d = field.distanceAt(x, z);
      const band = UNDERSTORY_BANDS.find((b) => d >= b.from && d < b.to);
      if (!band) continue;
      const density = Math.min(1.4, Math.max(0.1, 0.7 + 0.9 * clumps(x / 30, z / 30)));
      if (hash(gx, gz, 63) >= band.chance * density) continue;
      if (tileAt(l, x, z) === null || stream.nearest(x, z).bankDistance <= UNDERSTORY_BANK_M) {
        continue;
      }
      if (isSteepAt(l, x, z)) continue;
      placements.push({
        model: hash(gx, gz, 64) < 0.5 ? 'underbrush-1' : 'underbrush-2',
        worldX: x,
        worldZ: z,
        rotationY: hash(gx, gz, 65) * Math.PI * 2,
        scale: UNDERSTORY_SCALE[0] + hash(gx, gz, 66) * (UNDERSTORY_SCALE[1] - UNDERSTORY_SCALE[0]),
        group: 'floor',
      });
    }
  }
  return placements;
}

// --- Kamínky a štěrk ---

/** Velikost kamínku: násobek modelu (≈ 0,3 m) → 0,4–1 m (drobné kameny jako v 0 A.D.). */
export const PEBBLE_SCALE: readonly [number, number] = [1.3, 3.3];
/** Krok podél osy vody pro shluky štěrku na břehu (m). */
export const PEBBLE_STEP_M = 3;
/** Základ čísel stanic řek – shluky nesdílí vzor s potokem (jako `RIVER_STATION_BASE`). */
const PEBBLE_RIVER_BASE = 3_000_000;
/** Rozteč kandidátních shluků na skalnatých místech (m). */
export const ROCKY_SPACING_M = 7;
/** Skalnatost (`Relief.rockinessAt`), od které se na místě objevují kamínky. */
export const ROCKY_MIN = 0.3;
/** Kolem skalního výchozu: pravděpodobnost shluku a poloměr (násobek velikosti skály, m). */
export const OUTCROP_CHANCE = 0.55;
const OUTCROP_RADIUS_M = 1.1;

function pebble(
  l: Landscape,
  stream: StreamCenterline,
  x: number,
  z: number,
  k: number,
  i: number,
  minBank: number,
  maxBank: number,
): DecorPlacement | null {
  if (tileAt(l, x, z) === null) return null;
  const bank = stream.nearest(x, z).bankDistance;
  if (bank < minBank || bank > maxBank) return null;
  return {
    model: hash(k, 90 + i, 71) < 0.55 ? 'pebbles-1' : 'pebbles-2',
    worldX: x,
    worldZ: z,
    rotationY: hash(k, 100 + i, 71) * Math.PI * 2,
    scale: PEBBLE_SCALE[0] + hash(k, 110 + i, 71) * (PEBBLE_SCALE[1] - PEBBLE_SCALE[0]),
  };
}

/** Shluk kamínků kolem středu (cx, cz) v poloměru `radius`; bez id. */
function cluster(
  out: DecorPlacement[],
  l: Landscape,
  stream: StreamCenterline,
  cx: number,
  cz: number,
  radius: number,
  count: number,
  k: number,
  minBank: number,
  maxBank: number,
): void {
  for (let i = 0; i < count; i++) {
    const angle = hash(k, 10 + i, 72) * Math.PI * 2;
    const r = Math.sqrt(hash(k, 30 + i, 72)) * radius;
    const p = pebble(
      l,
      stream,
      cx + Math.cos(angle) * r,
      cz + Math.sin(angle) * r,
      k,
      i,
      minBank,
      maxBank,
    );
    if (p) out.push(p);
  }
}

/**
 * Kamínky a štěrk: shluky na březích potoka a řek (víc u rychlé vody a v tůních – štěrkové
 * náplavy), na skalnatých svazích a hřbetech (`rockinessAt`) a kolem skalních výchozů
 * (`rocks` – skály a balvany z vrstvy překážek). Bez id.
 */
export function pebblePlacements(
  l: Landscape,
  stream: StreamCenterline,
  rivers: readonly StreamCenterline[],
  relief: Pick<Relief, 'rockinessAt'>,
  rocks: readonly DecorPlacement[],
): DecorPlacement[] {
  const out: DecorPlacement[] = [];

  // břehy: štěrkové náplavy podél osy potoka a každé řeky
  const axes = [stream, ...rivers];
  axes.forEach((axis, a) => {
    const base = a === 0 ? 0 : (a + 1) * PEBBLE_RIVER_BASE;
    for (const station of streamStations(axis, PEBBLE_STEP_M)) {
      const s: StreamStation = station;
      for (const side of [-1, 1]) {
        const k = (s.index + base) * 2 + (side > 0 ? 1 : 0);
        const here: StreamSample = stream.nearest(s.x + s.nx * side * 0.5, s.z + s.nz * side * 0.5);
        // rychlá voda nese štěrk, v tůni se kamínky usazují na břehu
        const chance = 0.1 + 0.3 * here.speed + 0.2 * here.pool;
        if (hash(k, 1, 73) >= chance) continue;
        const offset = here.halfWidth + (hash(k, 2, 73) - 0.4) * 2.2;
        cluster(
          out,
          l,
          stream,
          s.x + s.nx * side * offset,
          s.z + s.nz * side * offset,
          1.3,
          2 + Math.floor(hash(k, 3, 73) * 3),
          k,
          -0.3,
          2.5,
        );
      }
    }
  });

  // skalnatá místa: svahy a hřbety, kde scéna kreslí skalnatý povrch
  const half = (l.size * l.cellSizeM) / 2;
  const cells = Math.floor((l.size * l.cellSizeM) / ROCKY_SPACING_M);
  for (let gz = 0; gz < cells; gz++) {
    for (let gx = 0; gx < cells; gx++) {
      const x = -half + (gx + hash(gx, gz, 81)) * ROCKY_SPACING_M;
      const z = -half + (gz + hash(gx, gz, 82)) * ROCKY_SPACING_M;
      if (tileAt(l, x, z) === null) continue;
      const rocky = relief.rockinessAt(x, z);
      if (rocky < ROCKY_MIN || hash(gx, gz, 83) >= 0.3 * rocky) continue;
      cluster(
        out,
        l,
        stream,
        x,
        z,
        1.6,
        2 + Math.floor(hash(gx, gz, 84) * 3),
        gz * cells + gx + 7_000_000,
        1,
        Infinity,
      );
    }
  }

  // skalní výchozy a balvany: drobná suť u paty
  rocks.forEach((rock, i) => {
    if (!isRock(rock.model) || hash(i, 1, 85) >= OUTCROP_CHANCE) return;
    cluster(
      out,
      l,
      stream,
      rock.worldX,
      rock.worldZ,
      OUTCROP_RADIUS_M + 1.2 * rock.scale,
      2 + Math.floor(hash(i, 2, 85) * 3),
      i + 11_000_000,
      0.5,
      Infinity,
    );
  });
  return out;
}

/** Skála nebo balvan (ne souš, keř ani pařez). */
function isRock(model: DecorModel): boolean {
  return model.startsWith('rock') || model === 'boulder' || model.startsWith('stone');
}
