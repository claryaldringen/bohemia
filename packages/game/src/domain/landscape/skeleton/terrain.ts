import { detCos, detSin, length2, smoothstep } from '../det-math';
import { distanceToMask } from '../grid';
import { SKELETON_CONFLUENCE } from '../premium/confluence';
import { borderDistance, RIVER } from '../premium/river';
import { createRandom, deriveSeed, type Random } from '../random';
import { buildStream, planStream, type ChannelSample, type StreamPlan } from '../stream';
import { carveGullies, gullyBlockedCells } from '../gullies';
import { withStreamFord } from '../stream-ford';
import { joinStreamMouth } from './stream-mouth';
import { placeWetlands, wetlandBlockedCells } from '../wetlands';
import { planPromontory, sculptStreamRocks, type PromontoryPlan } from '../stream-rocks';
import {
  carveStream,
  chooseVillageSite,
  clearOfMountains,
  flattenAround,
  generateTerrain,
  routeStream,
  wallStreamCost,
  siteKeepsWater,
  terrainStart,
  WATER_DEPTH_M,
  type MountainWallOptions,
  type PassStreamOptions,
  type Terrain,
} from '../terrain';
import { LANDSCAPE_SIZE, type StreamPoint } from '../types';
import { portTile } from './ports-map';
import { FLOODPLAIN_MEANDERS, INCISED_MEANDERS } from './meanders';
import { planRiverCourses } from './river-course';
import { carveRiverCourses } from './rivers';
import { addSideArms } from './side-arms';
import { mountainWallZones, sculptMountainWalls } from './mountain-wall';
import { MOUNTAIN_WALL, SKELETON_MAP } from './rules-map';
import { edgeSideOf, passEntryCandidates, passStreamStart } from './pass-entry';
import type { MapSide, SkeletonSlice } from './types';

// Terén mapy s řekou kostry (world-skeleton.md – Mapa z kostry, „řeka první“): výšky a sesypání
// svahů jako dnes, náklon k výtoku, koryta řek z bodů výřezu, potok mapy jako přítok od okraje do
// řeky (u pramene do počátku řeky), místo pro vesnici dál od řek, koryto potoka a skály u něj.
// Výřez bez řeky (jen stezka) dá terén suché mapy beze změny. Okrajová mapa u hor (`mountains`):
// potok a ves se stopě stěny vyhnou, masiv podél stran k horám (`sculptMountainWalls`) se postaví
// na hotový terén s údolím kolem vody; výřez bez `mountains` (i uložený dřív) bit po bitu jako dřív.

type Cell = { x: number; y: number };

/** Parametry terénu z kostry – prémie na kostře (`premium: 2`) změní brody řeky. */
export interface SkeletonTerrainOptions {
  /**
   * Jen jeden brod na každé řece (vyvýšenina nad brodem – stezka kostry pak řeku přejde právě
   * jím); výchozí 1–2 brody.
   */
  readonly singleFord?: boolean;
  /**
   * Říční niva (`premium/river-floodplain.ts`): hlavní tok s pásem velkých meandrů
   * (`meanderBelt`) a širší rovnou nivou (`FLOODPLAIN_MEANDERS.floodplainCells`). Body okraje
   * ani trasy kostry se nemění.
   */
  readonly floodplain?: boolean;
  /**
   * Skalní meandr (`premium/meander-spur.ts`): hlavní tok se zaklesnutými meandry
   * (`incisedBelt`) a úzkým dnem (`INCISED_MEANDERS.floodplainCells`), brod hned vedle velkého
   * ohybu a potok mapy ústí do řeky u brodu, ne do jádra smyčky (`INCISED_MEANDERS.mouthCells`).
   * Body okraje ani trasy kostry se nemění.
   */
  readonly incised?: boolean;
  /**
   * Soutok dvou toků (`premium/confluence.ts`): potok mapy je přítok – menší řeka, šířka u ústí
   * aspoň `SKELETON_CONFLUENCE.tributaryShare` šířky řeky kostry v soutoku (`widenTributary`).
   */
  readonly tributary?: boolean;
  /**
   * Horský průsmyk na kostře (`premium/relief.ts`): potok z průlomu (`PassStreamOptions`) u bodu
   * stezky, který je na své straně mapy sám a aspoň `cornerGapCells` od rohu (`passEntryTrails`,
   * los ze seedu terénu; brána u hor jen na straně k horám – `mountainPassEntries`), pramen
   * `trailGapCells` políček od bodu stezky ke středu strany. Jen výřez bez řeky.
   */
  readonly passStream?: {
    readonly stream: PassStreamOptions;
    readonly trailGapCells: number;
    readonly cornerGapCells: number;
  };
}

/**
 * Stěna hor okrajové mapy (`TerrainOptions.mountainWall`): strany k horám, zóny stěny z výřezu
 * a masiv z vlastního seedu (`mountain-wall`). Výřez bez `mountains` – žádná. Na straně průsmyku
 * (`passSide`) se masiv stěny nestaví – tam jsou masivy průsmyku (`premium/relief.ts`), zóny stěny
 * (pás, stopa) platí dál.
 */
function mountainWall(
  seed: number,
  slice: SkeletonSlice,
  passSide?: MapSide,
): MountainWallOptions | undefined {
  const mountains = slice.mountains ?? [];
  if (mountains.length === 0) return undefined;
  return {
    sides: mountains.map(edgeSideOf),
    villageEdgeCells: MOUNTAIN_WALL.villageEdgeCells,
    zones: mountainWallZones(slice, LANDSCAPE_SIZE),
    footprintCost: MOUNTAIN_WALL.streamFootprintCost,
    sculpt: (terrain) =>
      sculptMountainWalls(
        terrain,
        slice,
        createRandom(deriveSeed(seed, 'mountain-wall')),
        passSide,
      ),
  };
}

/**
 * Terén suché mapy – s průsmykem potok z průlomu u bodu stezky (žádný bod se nehodí = terén bez
 * průlomu). Brána u hor (world-skeleton.md – Hranice po horách): průlom jen u bodu stezky na
 * straně k horám (`mountainPassEntries`), masivy průsmyku tam nahradí stěnu; když se tam nevejde,
 * los ze všech bodů jako na mapě bez hor (mezera ve stěně u stezky k horám zůstane).
 */
function dryTerrain(
  seed: number,
  version: 1 | 2,
  slice: SkeletonSlice,
  options: SkeletonTerrainOptions,
): Terrain {
  const pass = options.passStream;
  const entries = pass ? passEntryCandidates(slice, LANDSCAPE_SIZE, pass.cornerGapCells) : [];
  if (!pass || entries.length === 0) {
    const wall = mountainWall(seed, slice);
    return wall
      ? generateTerrain(seed, version, { mountainWall: wall })
      : generateTerrain(seed, version);
  }
  const pick = createRandom(deriveSeed(seed, 'pass-entry')).next();
  const entry = entries[Math.min(entries.length - 1, Math.floor(pick * entries.length))]!;
  const wall = mountainWall(seed, slice, entry.side);
  return generateTerrain(seed, version, {
    passStream: {
      ...pass.stream,
      start: passStreamStart(entry, LANDSCAPE_SIZE, pass.trailGapCells),
    },
    ...(wall ? { mountainWall: wall } : {}),
  });
}

/**
 * Terén mapy z výřezu kostry. Bez řeky ve výřezu terén suché mapy (`generateTerrain`, bit po bitu;
 * s horským průsmykem potok z průlomu u bodu stezky – `passStream`).
 * S řekou: když trasa řeky nebo potoka nevede, vrátí terén suché mapy bez `rivers` – pokus pak
 * neprojde pásmem (`checkBand` – `skeleton-rivers`).
 */
export function generateSkeletonTerrain(
  seed: number,
  version: 1 | 2,
  slice: SkeletonSlice,
  options: SkeletonTerrainOptions = {},
): Terrain {
  if (version !== 1 && version !== 2) {
    throw new RangeError(`Neznámá verze vrstvy terénu: ${String(version)}`);
  }
  if (slice.rivers.length === 0) return dryTerrain(seed, version, slice, options);
  const wall = mountainWall(seed, slice);
  return (
    riverTerrain(seed, version, slice, options, wall) ??
    (wall ? generateTerrain(seed, version, { mountainWall: wall }) : generateTerrain(seed, version))
  );
}

/** Kam slepé rameno ani ostrůvek nesmí: ostrožny a strže (`blocked`) a stopa stěny hor. */
function sideArmBlocked(
  blocked: Uint8Array | null,
  wall: MountainWallOptions | undefined,
  size: number,
): Uint8Array | null {
  if (!wall) return blocked;
  const free = clearOfMountains(wall, size, new Uint8Array(size * size).fill(1));
  return free.map((v, i) => (v && !blocked?.[i] ? 0 : 1));
}

function riverTerrain(
  seed: number,
  version: 1 | 2,
  slice: SkeletonSlice,
  options: SkeletonTerrainOptions,
  wall: MountainWallOptions | undefined,
): Terrain | null {
  const size = LANDSCAPE_SIZE;
  const { random, relief, heights } = terrainStart(seed, size);
  tiltTowardOutflow(heights, size, slice);
  const courses = planRiverCourses(
    heights,
    size,
    slice,
    createRandom(deriveSeed(seed, 'skeleton-courses')),
  );
  if (!courses || courses.length === 0) return null;
  const terrain: Terrain = {
    size,
    heights,
    water: new Uint8Array(size * size),
    villageSite: { x: size >> 1, y: size >> 1 },
    stream: [],
  };
  carveRiverCourses(terrain, courses, deriveSeed(seed, 'skeleton-rivers'), {
    floodplainCells: options.floodplain
      ? FLOODPLAIN_MEANDERS.floodplainCells
      : options.incised
        ? INCISED_MEANDERS.floodplainCells
        : RIVER.floodplainCells,
    singleFord: options.singleFord === true,
    meanderBelt: options.floodplain === true,
    incised: options.incised === true,
  });
  const rivers = terrain.rivers!;
  const riverWater = terrain.water;
  const riverDistance = distanceToMask(riverWater, size);

  // Potok mapy – přítok řeky (u pramene počátek řeky).
  const mouth = options.incised ? mouthNearFord(rivers[0]!, riverWater, size) : null;
  const stream = planMapStream(
    heights,
    size,
    relief,
    slice,
    rivers,
    riverDistance,
    random,
    mouth,
    options.tributary === true,
    wall,
  );
  if (!stream) return null;
  let { samples, water } = stream.built;

  const riverClear = villageAllowed(rivers, size);
  const allowed = wall ? clearOfMountains(wall, size, riverClear) : riverClear;
  const villageSite = chooseVillageSite(heights, water, size, random, allowed);
  if (!allowed[villageSite.y * size + villageSite.x]) return null;
  const rocks = version === 2 ? createRandom(deriveSeed(seed, 'stream-rocks')) : null;
  let promontory: PromontoryPlan | null = null;
  if (rocks) {
    promontory = planPromontory(stream.plan, heights, size, villageSite, rocks);
    const looped = promontory ? buildStream(stream.plan, heights, size, promontory.loop) : null;
    if (
      looped &&
      siteKeepsWater(looped.water, size, villageSite) &&
      clearOfRiver(looped.water, riverDistance)
    ) {
      samples = looped.samples;
      water = looped.water;
    } else {
      promontory = null;
    }
  }
  // Voda potoka nezasáhne do koryta řeky – dno řeky zůstane.
  for (let i = 0; i < water.length; i++) if (riverWater[i]) water[i] = 0;

  flattenAwayFromRiver(heights, size, villageSite, riverDistance);
  const before = rocks ? heights.slice() : null;
  const mouthLevel = levelNear(rivers, samples.at(-1)!);
  const levels = carveStream(
    heights,
    water,
    samples,
    size,
    0.8 + random.next() * 0.6,
    mouthLevel - WATER_DEPTH_M,
  );
  let min = Infinity;
  for (const h of heights) min = Math.min(min, h);
  const allWater = Uint8Array.from(water, (v, i) => v | riverWater[i]!);
  const sculpted =
    rocks && before
      ? sculptStreamRocks(
          heights,
          before,
          allWater,
          samples,
          levels,
          size,
          villageSite,
          promontory,
          rocks,
        )
      : null;
  // Rokle a strže (terén 2, `gullies.ts`) – mimo vodu řek i potoka a ostrožny.
  const gullies =
    version === 2
      ? carveGullies(
          {
            heights,
            water: allWater,
            size,
            villageSite,
            blocked: gullyBlockedCells(size, sculpted?.promontories),
          },
          createRandom(deriveSeed(seed, 'gullies')),
        )
      : null;
  if (gullies) heights.set(gullies.heights);

  const ownPoints = samples.map((p, k): StreamPoint => {
    const point = {
      x: p.x,
      y: p.y,
      halfWidthLeft: p.left,
      halfWidthRight: p.right,
      level: levels[k]! - min,
      shallow: p.shallow,
    };
    return sculpted
      ? { ...point, bankLeft: sculpted.bankLeft[k]!, bankRight: sculpted.bankRight[k]! }
      : point;
  });
  // Konec potoka až do vody řeky (`stream-mouth.ts`).
  const streamPoints = joinStreamMouth(ownPoints, rivers);
  // Slepá ramena a ostrůvky (terén 2, `side-arms.ts`) – říční niva a skalní meandr mají vlastní tvary.
  const arms =
    version === 2 && options.floodplain !== true && options.incised !== true
      ? addSideArms(
          {
            size,
            heights,
            water: allWater,
            rivers,
            stream: withStreamFord(streamPoints, size, sculpted?.promontories).map((p) => ({
              ...p,
              level: p.level + min,
            })),
            villageSite,
            blocked: sideArmBlocked(
              wetlandBlockedCells(size, sculpted?.promontories, gullies?.gullies),
              wall,
              size,
            ),
            ...(options.tributary ? { mouthCells: SKELETON_MAP.tributaryArmCells } : {}),
          },
          deriveSeed(seed, 'side-arms'),
        )
      : null;
  const allCourses = arms ? [...rivers, ...arms.courses] : rivers;
  // Mokřady v nivě a prameniště (terén 2, `wetlands.ts`) – u potoka i řek, mimo jejich brody.
  const wet =
    version === 2
      ? placeWetlands(
          {
            heights,
            water: allWater,
            size,
            villageSite,
            waterDepthM: WATER_DEPTH_M,
            floorM: min,
            fords: [
              ...withStreamFord(streamPoints, size, sculpted?.promontories),
              ...allCourses.flat(),
            ].filter((p) => p.shallow),
            blocked: wetlandBlockedCells(size, sculpted?.promontories, gullies?.gullies),
          },
          createRandom(deriveSeed(seed, 'wetlands')),
        )
      : null;
  if (wet) heights.set(wet.heights);
  // Stěna hor na hotový terén (údolí kolem řek a potoka) – jen zvedá, nejnižší políčko zůstane.
  wall?.sculpt({ size, heights, water: wet ? wet.water : allWater, villageSite });
  for (let i = 0; i < heights.length; i++) heights[i] = heights[i]! - min;
  const shiftedRivers = allCourses.map((course) =>
    course.map((p) => ({ ...p, level: p.level - min })),
  );
  return {
    size,
    heights,
    water: wet ? wet.water : allWater,
    villageSite,
    stream: streamPoints,
    ...(sculpted ? { promontories: sculpted.promontories } : {}),
    rivers: shiftedRivers,
    ...(terrain.riverArms || arms?.arms.length
      ? { riverArms: [...(terrain.riverArms ?? []), ...(arms?.arms ?? [])] }
      : {}),
    ...(terrain.incisedForm ? { incisedForm: terrain.incisedForm } : {}),
    ...(gullies ? { gullies: gullies.gullies } : {}),
    ...(wet
      ? { wetlands: [...wet.wetlands, ...(arms?.wetlands ?? [])], springs: wet.springs }
      : {}),
  };
}

/**
 * Náklon k výtoku: políčko dostane `tiltM` × podíl vzdálenosti od výtoku k součtu vzdáleností od
 * výtoku a od nejbližšího vtoku – u vtoku celé, u výtoku nic. U pramene roste terén od výtoku dál
 * i za bodem pramene (`tiltM` na `sourceCells`, nejvýš dvojnásobek) – potok mapy k prameni teče
 * z kopce.
 */
function tiltTowardOutflow(heights: Float32Array, size: number, slice: SkeletonSlice): void {
  const out = slice.rivers.find((p) => p.flow === 'out');
  if (!out) return;
  const outTile = portTile(out.side, out.at, size);
  const heads = slice.rivers
    .filter((p) => p.flow === 'in')
    .map((p) => portTile(p.side, p.at, size));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const toOut = length2(x - outTile.x, y - outTile.y);
      let toHead = Infinity;
      for (const h of heads) toHead = Math.min(toHead, length2(x - h.x, y - h.y));
      const share =
        heads.length === 0
          ? Math.min(2, toOut / SKELETON_MAP.sourceCells)
          : toOut / (toOut + toHead);
      heights[y * size + x] = heights[y * size + x]! + SKELETON_MAP.tiltM * share;
    }
  }
}

interface MapStream {
  readonly plan: ReturnType<typeof planStream>;
  readonly built: { samples: ChannelSample[]; water: Uint8Array };
}

/**
 * Přítok soutoku (`SkeletonTerrainOptions.tributary`): šířky potoka (i tůní a mělčin) násobí
 * jedno číslo, aby medián šířky v posledních `TRIBUTARY_MOUTH` bodech trasy byl aspoň
 * `SKELETON_CONFLUENCE.tributaryShare` šířky řeky nejblíž ústí – menší řeka, širší než potok.
 */
function widenTributary(plan: StreamPlan, rivers: readonly (readonly StreamPoint[])[]): StreamPlan {
  const end = plan.base.at(-1)!;
  let near = rivers[0]![0]!;
  for (const course of rivers) {
    for (const p of course) {
      if (length2(p.x - end.x, p.y - end.y) < length2(near.x - end.x, near.y - end.y)) near = p;
    }
  }
  const tail = plan.left
    .slice(-TRIBUTARY_MOUTH)
    .map(
      (l, k) =>
        l + plan.right[plan.right.length - Math.min(TRIBUTARY_MOUTH, plan.right.length) + k]!,
    )
    .sort((a, b) => a - b);
  const width = tail[tail.length >> 1]!;
  const target = SKELETON_CONFLUENCE.tributaryShare * (near.halfWidthLeft + near.halfWidthRight);
  const scale = Math.max(1, target / width);
  return {
    ...plan,
    left: plan.left.map((l) => l * scale),
    right: plan.right.map((r) => r * scale),
  };
}

/** Kolik posledních bodů trasy potoka měří šířku u ústí (`widenTributary`). */
const TRIBUTARY_MOUTH = 12;

/**
 * Potok mapy: od okraje (aspoň `streamMouthPortCells` od bodů řeky i od vody řeky) do řeky – cíl
 * je souš hned u vody řeky, u pramene okolí počátku hlavního toku. Starty se zkouší od nejdál od
 * řeky (s losem); potok musí téct z kopce – start výš než ústí.
 */
function planMapStream(
  heights: Float32Array,
  size: number,
  relief: number,
  slice: SkeletonSlice,
  rivers: readonly (readonly StreamPoint[])[],
  riverDistance: Float32Array,
  random: Random,
  mouth: ((i: number) => boolean) | null = null,
  tributary = false,
  wall?: MountainWallOptions,
): MapStream | null {
  const ports = slice.rivers.map((p) => portTile(p.side, p.at, size));
  // Okrajová mapa u hor: potok nezačíná na straně k horám a neprůchozím pásem stěny nevede.
  const mountains = slice.mountains ?? [];
  const band = (i: number): boolean => wallStreamCost(wall, i) === Infinity;
  const source = slice.rivers.some((p) => p.flow === 'in') ? null : rivers[0]![0]!;
  const minGap = SKELETON_MAP.streamMouthPortCells;
  // Okrajová mapa u hor: napřed starty dál od hor než místo pro ves (`villageEdgeCells`) – potok
  // pak vede tam, kde ves smí stát.
  const remote = wall ? clearOfMountains(wall, size) : null;
  const remoteFrom = (t: Cell): number => (!remote || remote[t.y * size + t.x] ? 1 : 0);
  const candidates: { tile: number; score: number; remote: number }[] = [];
  const low = 24;
  const high = size - 1 - 24;
  for (const side of ['N', 'E', 'S', 'W'] as const) {
    if (mountains.includes(side)) continue;
    for (let at = low; at <= high; at++) {
      const t = portTile(side, at, size);
      const tile = t.y * size + t.x;
      const far = ports.every((p) => length2(p.x - t.x, p.y - t.y) >= minGap);
      if (!far || riverDistance[tile]! < minGap || band(tile)) continue;
      candidates.push({
        tile,
        score: riverDistance[tile]! + random.next() * 16,
        remote: remoteFrom(t),
      });
    }
  }
  candidates.sort((a, b) => b.remote - a.remote || b.score - a.score || a.tile - b.tile);
  const gap = RIVER.streamGapCells;
  const isGoal = source
    ? (i: number): boolean =>
        riverDistance[i]! > 0 &&
        length2((i % size) - source.x, Math.floor(i / size) - source.y) <= 2.5
    : (i: number): boolean =>
        riverDistance[i]! > 0 &&
        riverDistance[i]! <= 1 &&
        // Ne do rovného úseku řeky u okraje – potok ústí uvnitř mapy.
        borderDistance(i, size) > SKELETON_MAP.portLeadCells &&
        (mouth === null || mouth(i));
  const extraCost = (i: number): number => {
    if (riverDistance[i] === 0 || band(i)) return Infinity;
    if (isGoal(i)) return 0;
    return (
      (1.5 * Math.max(0, 2 * gap - riverDistance[i]!)) / gap +
      borderCost(i, size) +
      wallStreamCost(wall, i)
    );
  };
  for (const { tile } of candidates.slice(0, SKELETON_MAP.streamStartTries)) {
    const path = routeStream(heights, size, relief, random, { start: tile, isGoal, extraCost });
    if (path.length < 2) continue;
    if (heights[path[0]!]! <= heights[path.at(-1)!]!) continue;
    const own = planStream(path, heights, size, random);
    const plan = tributary ? widenTributary(own, rivers) : own;
    const built = buildStream(plan, heights, size, null);
    if (!built) continue;
    const first = built.samples[0]!;
    if (borderDistance(Math.round(first.y) * size + Math.round(first.x), size) !== 0) continue;
    return { plan, built };
  }
  return null;
}

/**
 * Ústí potoka pod skalní ostrožnou (`SkeletonTerrainOptions.incised`): nejvýš
 * `INCISED_MEANDERS.mouthCells` od brodu řeky a mimo jádro smyčky – z místa nejvýš `mouthRayHits`
 * ze 16 paprsků narazí do `mouthRayCells` na vodu řeky (v jádru smyčky je voda ze tří stran).
 * Řeka bez jediného brodu: ústí kdekoli.
 */
function mouthNearFord(
  river: readonly StreamPoint[],
  riverWater: Uint8Array,
  size: number,
): ((i: number) => boolean) | null {
  const I = INCISED_MEANDERS;
  const shallow = river.flatMap((p) => (p.shallow ? [p] : []));
  if (shallow.length === 0) return null;
  const ford = shallow[Math.floor(shallow.length / 2)]!;
  const RAYS = 16;
  const rays = Array.from({ length: RAYS }, (_, j) => ({
    x: detCos((2 * Math.PI * j) / RAYS),
    y: detSin((2 * Math.PI * j) / RAYS),
  }));
  return (i) => {
    const x = i % size;
    const y = Math.floor(i / size);
    if (length2(x - ford.x, y - ford.y) > I.mouthCells) return false;
    let hits = 0;
    for (const r of rays) {
      for (let d = 2; d <= I.mouthRayCells; d++) {
        const px = Math.round(x + r.x * d);
        const py = Math.round(y + r.y * d);
        if (px < 0 || py < 0 || px >= size || py >= size) break;
        if (riverWater[py * size + px]) {
          hits++;
          break;
        }
      }
    }
    return hits <= I.mouthRayHits;
  };
}

/** Potok mimo start nevede podél okraje mapy (jen první políčko trasy leží na okraji). */
function borderCost(i: number, size: number): number {
  return borderDistance(i, size) === 0 ? Infinity : 0;
}

/** Ves aspoň `RIVER.villageMinCells` od každého bodu os řek (s rezervou na zaokrouhlení). */
function villageAllowed(rivers: readonly (readonly StreamPoint[])[], size: number): Uint8Array {
  const axis = new Uint8Array(size * size);
  for (const course of rivers) {
    for (const p of course) axis[Math.round(p.y) * size + Math.round(p.x)] = 1;
  }
  const distance = distanceToMask(axis, size);
  return Uint8Array.from(distance, (d) => (d >= RIVER.villageMinCells + 0.75 ? 1 : 0));
}

/** Voda smyčky potoka zůstane aspoň `streamGapCells` / 3 od vody řeky. */
function clearOfRiver(water: Uint8Array, riverDistance: Float32Array): boolean {
  for (let i = 0; i < water.length; i++) {
    if (water[i] && riverDistance[i]! < RIVER.streamGapCells / 3) return false;
  }
  return true;
}

/** Hladina řeky v bodě osy nejblíž k danému místu (m, stejný základ jako výšky). */
function levelNear(rivers: readonly (readonly StreamPoint[])[], p: Cell): number {
  let best = Infinity;
  let level = 0;
  for (const course of rivers) {
    for (const q of course) {
      const d = length2(q.x - p.x, q.y - p.y);
      if (d < best) {
        best = d;
        level = q.level;
      }
    }
  }
  return level;
}

/**
 * Rovina kolem místa pro vesnici (`flattenAround`) nezmění údolí řeky: u vody řeky nic, plně až
 * od `villageFlattenRiverCells[1]` políček od vody.
 */
function flattenAwayFromRiver(
  heights: Float32Array,
  size: number,
  site: Cell,
  riverDistance: Float32Array,
): void {
  const before = heights.slice();
  flattenAround(heights, size, site);
  const [near, far] = SKELETON_MAP.villageFlattenRiverCells;
  for (let i = 0; i < heights.length; i++) {
    const keep = smoothstep(near, far, riverDistance[i]!);
    heights[i] = before[i]! + (heights[i]! - before[i]!) * keep;
  }
}
