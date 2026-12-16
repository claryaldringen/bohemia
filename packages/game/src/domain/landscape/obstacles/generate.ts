import { buildForestField, type ForestField } from '../forest-field';
import { transferPrecision } from '../quantize';
import { buildRelief } from '../relief';
import { watersCenterline } from '../stream-geometry';
import type { Landscape } from '../types';
import { beeTreePlacements, clearAroundBeeTrees } from './bee-trees';
import type { ScatterContext } from './context';
import { edgeTreePlacements, forestScatter, impostorTreePlacements } from './forest-trees';
import { meadowTreePlacements } from './meadow-trees';
import { clearCliffFaces, clearSteepSlopes, cliffRockPlacements } from './cliff-rocks';
import { rockAndShrubPlacements } from './rocks-shrubs';
import { oreRockPlacements, premiumRockClearing, quarryRockPlacements } from './premium-rocks';
import {
  OBSTACLE_KINDS,
  OBSTACLE_LOOKS,
  type ObstacleKind,
  type ObstacleLayer,
  type ObstacleLook,
  type ObstaclePlacement,
} from './types';
import { deadwoodPlacements, pinePlacements, youngTreePlacements } from './woodland';

/** Rozmisťovače vrstvy překážek nad krajinou s přesností prohlížeče. */
export interface ObstacleGroups {
  /** 3D stromy okraje lesa (2–3 řady, lem a ojedinělé stromy v louce). */
  edge: ObstaclePlacement[];
  /** Vnitřek lesa (impostory). */
  interior: ObstaclePlacement[];
  /** Břehový porost a stromy v loukách. */
  meadow: ObstaclePlacement[];
  pines: ObstaclePlacement[];
  young: ObstaclePlacement[];
  /** Souše, padlé stromy a pařezy. */
  deadwood: ObstaclePlacement[];
  /** Keře, kameny, balvany, skalní výchozy a vrby. */
  rocksAndShrubs: ObstaclePlacement[];
  /** Skály a suť na stěnách u potoka – jen vrstva 2 (jinak prázdné). */
  cliffRocks: ObstaclePlacement[];
  /** Brtě – jen krajina s assetem brtí (jinak prázdné). */
  beeTrees: ObstaclePlacement[];
  /** Výchozy a suť lomu – jen krajina s assetem lomu (jinak prázdné). */
  quarryRocks: ObstaclePlacement[];
  /** Zlaté výchozy a kameny ložiska – jen krajina s assetem zlata (jinak prázdné). */
  oreRocks: ObstaclePlacement[];
}

/** Seznam `L` obsahuje všechny klíče `K` – jinak `never` (pojistka úplnosti při kompilaci). */
type Exhaustive<K, L extends readonly K[]> = [Exclude<K, L[number]>] extends [never] ? L : never;

/**
 * Skupiny assetů prémiových krajin – kolem jejich překážek se uvolní místo ve všech ostatních
 * skupinách, skupiny assetů se navzájem nečistí.
 */
const PREMIUM_LIST = [
  'beeTrees',
  'quarryRocks',
  'oreRocks',
] as const satisfies readonly (keyof ObstacleGroups)[];
const PREMIUM_GROUPS: ReadonlySet<keyof ObstacleGroups> = new Set(PREMIUM_LIST);

/**
 * Skupiny v pořadí vrstvy – zdroje překážek (a tedy id) rostou, prémiové skupiny nakonec. Nová
 * skupina v `ObstacleGroups`, která tu chybí, je chyba typu (`Exhaustive`) – jinak by se jí
 * nečistilo místo ani nepřidala.
 */
const GROUP_LIST = [
  'edge',
  'interior',
  'meadow',
  'pines',
  'young',
  'deadwood',
  'rocksAndShrubs',
  'cliffRocks',
  ...PREMIUM_LIST,
] as const satisfies readonly (keyof ObstacleGroups)[];
const GROUP_ORDER: Exhaustive<keyof ObstacleGroups, typeof GROUP_LIST> = GROUP_LIST;

/** Skupiny po úpravě `clear` – prémiové skupiny zůstanou, jak jsou. */
function mapGroups(
  groups: ObstacleGroups,
  clear: (list: ObstaclePlacement[]) => ObstaclePlacement[],
): ObstacleGroups {
  const out = { ...groups };
  for (const key of GROUP_ORDER) if (!PREMIUM_GROUPS.has(key)) out[key] = clear(groups[key]);
  return out;
}

/** Kontext rozmisťovačů – pole lesa, osa potoka a tvar terénu z krajiny s přesností prohlížeče. */
export function scatterContext(landscape: Landscape, seed: number): ScatterContext {
  const l = transferPrecision(landscape);
  const version = landscape.obstacleLayer?.version ?? 1;
  const plainField = buildForestField(l, { remember: false });
  let maxHeight = 0;
  for (const h of l.heights) maxHeight = Math.max(maxHeight, h);
  return {
    landscape: l,
    // pole lesa jen převezme, když ho už má scéna – na serveru se po vygenerování zahodí;
    // vrstva 2: stromy mají okraj lesa i na hranách srázu (landscape.md – Sráz je skála), skály
    // a louky pole jen z políček
    field: version === 2 ? buildForestField(l, { remember: false, steepEdge: true }) : plainField,
    plainField,
    // Potok a u prémiových krajin s řekou i řeka – stromy ani kameny nestojí ve vodě žádného toku.
    stream: watersCenterline(l),
    relief: buildRelief(l),
    seed,
    maxHeight,
    version,
  };
}

/**
 * Pole lesa, podle kterého stojí stromy vrstvy překážek krajiny (u vrstvy 2 i se srázem mimo
 * les) – scéna podle něj kreslí plochu korun, podrost, zvuky a zvěř, aby seděly ke stromům.
 * Zapamatuje se (`buildForestField`) – vrstva překážek ho pak převezme.
 */
export function obstacleForestField(landscape: Landscape): ForestField {
  return buildForestField(transferPrecision(landscape), {
    steepEdge: (landscape.obstacleLayer?.version ?? 1) === 2,
  });
}

/**
 * Všechny překážky po skupinách (pro testy a měření; vrstvu skládá `generateObstacles`). Verze 2
 * přidá skály a suť na stěnách u potoka a na skalních stěnách (čelo nechá holé – `clearCliffFaces`)
 * a sráz nad `STEEP_SLOPE` nechá bez stromů a keřů (`clearSteepSlopes`); verze 1 je bit po bitu
 * jako dřív. Prémiové krajiny
 * přidají své překážky a kolem nich uvolní místo: „Brtě a lesní včely“ brtě, „Posvátný pramen“
 * skalku u pramene, „Stavební kámen“ výchozy a suť lomu, „Hluboká ložiska zlata“ shluk zlatých
 * výchozů a paseku kolem (krajina bez typu je beze změny).
 */
export function obstacleGroups(ctx: ScatterContext): ObstacleGroups {
  const forest = forestScatter(ctx);
  const meadow = meadowTreePlacements(ctx);
  const pines = pinePlacements(ctx, meadow);
  // Skály mění průchodnost pěšin a pochodu (`obstacleBlockRadiusM`) – stojí podle pole jen
  // z políček i s odstupem od borovic jako dřív; okraj lesa na srázu (`steepEdge`) je neposune.
  const rockPines =
    ctx.field === ctx.plainField
      ? pines
      : pinePlacements({ ...ctx, field: ctx.plainField }, meadow);
  let groups: ObstacleGroups = {
    edge: edgeTreePlacements(ctx, forest),
    interior: impostorTreePlacements(ctx, forest),
    meadow,
    pines,
    young: youngTreePlacements(ctx),
    deadwood: deadwoodPlacements(ctx),
    rocksAndShrubs: rockAndShrubPlacements(ctx, [...meadow, ...pines], [...meadow, ...rockPines]),
    cliffRocks: ctx.version === 2 ? cliffRockPlacements(ctx) : [],
    beeTrees: beeTreePlacements(ctx),
    quarryRocks: quarryRockPlacements(ctx),
    oreRocks: oreRockPlacements(ctx),
  };
  const bees = groups.beeTrees;
  if (bees.length > 0) groups = mapGroups(groups, (list) => clearAroundBeeTrees(list, bees));
  const rocks = [...groups.quarryRocks, ...groups.oreRocks];
  if (rocks.length > 0) groups = mapGroups(groups, premiumRockClearing(ctx, rocks));
  // Vrstva 2: čelo skalních stěn (landscape.md – Skalní stěny) i sráz nad `STEEP_SLOPE`
  // (landscape.md – Sráz je skála) jsou holá skála.
  if (ctx.version === 2) {
    groups = mapGroups(groups, clearCliffFaces(ctx));
    groups = mapGroups(groups, clearSteepSlopes(ctx));
  }
  return groups;
}

const EMPTY_LAYER_CACHE = new Map<string, ObstacleLayer>();

/**
 * Vrstva překážek krajiny – čistá funkce krajiny a seedu vrstvy (`landscape.obstacleLayer`).
 * Server i prohlížeč ji generují stejně: vychází z krajiny s přesností prohlížeče
 * (`transferPrecision`) a jen z deterministické matematiky. Krajina bez vrstvy (null) nemá
 * žádné překážky.
 */
export function generateObstacles(landscape: Landscape): ObstacleLayer {
  const layer = landscape.obstacleLayer;
  if (layer === null) return emptyLayer(landscape.size, landscape.cellSizeM);
  if (layer.version !== 1 && layer.version !== 2) {
    throw new RangeError(`Neznámá verze vrstvy překážek: ${String(layer.version)}`);
  }
  const groups = obstacleGroups(scatterContext(landscape, layer.seed));
  return packObstacles(
    GROUP_ORDER.flatMap((key) => groups[key]),
    landscape.size,
    landscape.cellSizeM,
    layer.version,
  );
}

const layerCache = new WeakMap<Landscape, ObstacleLayer>();

/**
 * Vrstva překážek krajiny, spočítaná jednou na objekt krajiny (generování trvá stovky ms).
 * Server drží krajiny v mezipaměti, prohlížeč má jednu – mezipaměť podle identity stačí.
 */
export function obstaclesOf(landscape: Landscape): ObstacleLayer {
  const cached = layerCache.get(landscape);
  if (cached) return cached;
  const layer = generateObstacles(landscape);
  layerCache.set(landscape, layer);
  return layer;
}

/**
 * Hotová vrstva překážek krajiny – `obstaclesOf` ji pak vrátí bez generování. Pro krajinu
 * z trvalé mezipaměti serveru (`packages/server/src/landscape-disk.ts`): vrstva uložená spolu
 * s krajinou je `obstaclesOf` téže krajiny, jen načtená z disku.
 */
export function rememberObstacles(landscape: Landscape, layer: ObstacleLayer): void {
  layerCache.set(landscape, layer);
}

function emptyLayer(size: number, cellSizeM: number): ObstacleLayer {
  const key = `${size}|${cellSizeM}`;
  const cached = EMPTY_LAYER_CACHE.get(key);
  if (cached) return cached;
  const layer = packObstacles([], size, cellSizeM);
  EMPTY_LAYER_CACHE.set(key, layer);
  return layer;
}

const KIND_CODES = new Map<ObstacleKind, number>(OBSTACLE_KINDS.map((k, i) => [k, i]));
const LOOK_CODES = new Map<ObstacleLook, number>(OBSTACLE_LOOKS.map((k, i) => [k, i]));

/**
 * Překážky do sloupců vrstvy a index po políčkách. Id musí přicházet vzestupně (rozmisťovače
 * je tak vytvářejí) – jinak chyba, protože by nešlo hledat půlením.
 */
export function packObstacles(
  placements: readonly ObstaclePlacement[],
  size: number,
  cellSizeM: number,
  version: 1 | 2 = 1,
): ObstacleLayer {
  const count = placements.length;
  const id = new Uint32Array(count);
  const x = new Float32Array(count);
  const z = new Float32Array(count);
  const kind = new Uint8Array(count);
  const look = new Uint8Array(count);
  const rotation = new Float32Array(count);
  const scale = new Float32Array(count);
  const impostor = new Uint8Array(count);
  const tileOf = new Int32Array(count);
  const tileCounts = new Uint32Array(size * size + 1);
  const half = (size * cellSizeM) / 2;
  const toTile = (v: number): number =>
    Math.min(size - 1, Math.max(0, Math.floor((v + half) / cellSizeM)));
  placements.forEach((p, i) => {
    if (i > 0 && p.id <= placements[i - 1]!.id) {
      throw new Error(`Id překážek musí růst: ${placements[i - 1]!.id} → ${p.id}.`);
    }
    id[i] = p.id;
    x[i] = p.x;
    z[i] = p.z;
    kind[i] = KIND_CODES.get(p.kind)!;
    look[i] = LOOK_CODES.get(p.look)!;
    rotation[i] = p.rotation;
    scale[i] = p.scale;
    impostor[i] = p.impostor ? 1 : 0;
    // políčko podle uložené (Float32) polohy – stejně jako při dotazech
    const tile = toTile(z[i]!) * size + toTile(x[i]!);
    tileOf[i] = tile;
    tileCounts[tile + 1]!++;
  });
  const tileStart = new Uint32Array(size * size + 1);
  for (let t = 0; t < size * size; t++) tileStart[t + 1] = tileStart[t]! + tileCounts[t + 1]!;
  const tileItems = new Uint32Array(count);
  const fill = tileStart.slice(0, size * size);
  for (let i = 0; i < count; i++) tileItems[fill[tileOf[i]!]!++] = i;
  return {
    version,
    count,
    id,
    x,
    z,
    kind,
    look,
    rotation,
    scale,
    impostor,
    tileStart,
    tileItems,
    size,
    cellSizeM,
  };
}
