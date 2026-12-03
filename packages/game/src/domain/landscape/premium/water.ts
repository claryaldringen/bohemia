import { length2 } from '../det-math';
import { deriveSeed } from '../random';
import { skeletonRoute, type SkeletonRoute } from '../skeleton/route';
import { streamCenterline } from '../stream-geometry';
import type { Terrain } from '../terrain';
import {
  promontoriesOf,
  SURFACE_CODES,
  type Landscape,
  type Promontory,
  type StreamPoint,
} from '../types';
import { tileCenterWorld } from '../world';
import { premiumAssetSize } from './assets';
import { addSkeletonConfluence, cartRouteToPlateau, SKELETON_CONFLUENCE } from './confluence';
import type { PremiumPass, PremiumPassContext } from './generate';
import { cellsOutline, ellipseOutline, streamPointWorld, type WorldPoint } from './geometry';
import { addConfluence, RIVER } from './river';
import { lineToEdges, skeletonRouteSite } from './route';
import { cellPointWorld, promontorySite, promontorySiteOf } from './relief';
import {
  addFloodplainIsland,
  addFloodplainTerrace,
  FLOODPLAIN_ISLAND,
  floodplainIsland,
} from './river-floodplain';
import { addMeanderSpur, MEANDER_SPUR, singleFordPoint } from './meander-spur';
import { chernozemEverywhere, chernozemFlat } from './soil-forest';
import type { PremiumSite, PremiumType } from './types';

// Prémiové typy vody (premium-landscapes.md – Typy krajin): soutok, říční niva a Skalní meandr na
// kostře (soutok i s vlastní řekou ve verzi 1) a asset náplavů zlatonosného potoka. Řeka mění
// terén (`river.ts`), náplavy jen označí místa v krajině. Prvky hledá server i prohlížeč
// z krajiny s přesností prohlížeče – jen det-math. Hodnoty jsou návrh Clauda, doladí je kalibrace.

const WATER = SURFACE_CODES.water;

/**
 * Zlatonosný potok (asset `gold-placers`): 3–6 náplavů zlatonosného písku na vnitřní straně oblouků potoka – nejostřejší
 * oblouky (stočení toku aspoň `minTurnRad` na ± 40 m), aspoň `spacingM` od sebe, dál než
 * `villageMinM` od vsi. Náplav leží `bankM` za okrajem vody, obrys je čočka podél břehu.
 */
export const GOLD_PLACERS = {
  count: [3, 6],
  minTurnRad: 0.6,
  spacingM: 150,
  villageMinM: 200,
  edgeM: 60,
  bankM: 3,
  halfLengthM: 15,
  halfWidthM: 5,
} as const;

function villageWorld(l: Landscape): { x: number; z: number } {
  return tileCenterWorld(l, l.villageSite.x, l.villageSite.y);
}

function half(l: Landscape): number {
  return (l.size * l.cellSizeM) / 2;
}

function insideMap(l: Landscape, x: number, z: number, margin: number): boolean {
  const h = half(l) - margin;
  return x >= -h && x <= h && z >= -h && z <= h;
}

// ── Řeka: prvky ──────────────────────────────────────────────────────────────────────────────

/** Středy brodů – souvislé úseky mělčin na ose řeky (index bodu uprostřed). */
function fordCenters(river: readonly StreamPoint[]): number[] {
  const centers: number[] = [];
  let start = -1;
  river.forEach((p, k) => {
    if (p.shallow && start < 0) start = k;
    if ((!p.shallow || k === river.length - 1) && start >= 0) {
      const end = p.shallow ? k : k - 1;
      centers.push(Math.round((start + end) / 2));
      start = -1;
    }
  });
  return centers;
}

/** Řeka a její brody jako prvky typu – řeka prémie (`l.river`), nebo hlavní tok kostry. */
function riverSites(
  l: Landscape,
  river: readonly StreamPoint[] | undefined = l.river,
): PremiumSite[] | null {
  if (!river || river.length < 2) return null;
  const line = lineToEdges(
    l,
    river.map((p) => streamPointWorld(l, p)),
  );
  const middle = line[Math.floor(line.length / 2)]!;
  const sites: PremiumSite[] = [{ kind: 'river', x: middle[0], z: middle[1], line }];
  for (const k of fordCenters(river)) {
    const [x, z] = streamPointWorld(l, river[k]!);
    sites.push({ kind: 'ford', x, z });
  }
  return sites;
}

// ── Průchody typů s řekou ────────────────────────────────────────────────────────────────────

function riverSeed(ctx: PremiumPassContext): number {
  return deriveSeed(ctx.seed, 'river');
}

const confluence = {
  fertilityAverageMean: true,
  terrain(terrain: Terrain, ctx: PremiumPassContext): Terrain {
    return addConfluence(terrain, riverSeed(ctx));
  },
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    const sites = riverSites(landscape);
    const spur = promontorySite(landscape, 'confluence');
    if (!sites || !spur) return null;
    const [x, z] = streamPointWorld(landscape, landscape.stream.at(-1)!);
    return [...sites, { kind: 'confluence', x, z }, spur];
  },
} satisfies PremiumPass;

// ── Prémie na kostře (premium: 2) ────────────────────────────────────────────────────────────

/**
 * Řeka kostry na místě „řeka“ (jeden vtok, jeden výtok – `SKELETON_PREMIUM_SLOTS`): hlavní tok
 * je jediná řeka mapy. Mapa bez řeky kostry (trasa nevedla) undefined.
 */
function skeletonRiver(l: Landscape): readonly StreamPoint[] | undefined {
  return l.rivers?.[0];
}

/**
 * Stezka kostry nivy a Skalního meandru (asset `trail` – `skeletonAssets`): na místě „brod“ trasa
 * stezky kostry přes mapu (null – trasa neexistuje, prvek typu chybí), na místě „řeka“ (výřez bez
 * stezky) undefined – brod tu slouží jen vesničanům (Martin 2. 12. 2026: „Ano, dejme u nich stezku
 * jako jeden z assetů“).
 */
function trailRoute(l: Landscape): SkeletonRoute | null | undefined {
  return l.skeleton?.trails.length ? skeletonRoute(l) : undefined;
}

/**
 * Plošina soutoku na kostře – změřená plocha aspoň `plateauMinShare` plochy podle losu
 * (`Promontory.targetHa`, `SKELETON_CONFLUENCE.plateauHa`).
 */
function plateauFits(promontory: Promontory): boolean {
  const target = promontory.targetHa;
  return target !== undefined && promontory.areaHa >= SKELETON_CONFLUENCE.plateauMinShare * target;
}

/**
 * Soutok na kostře: potok mapy už do řeky kostry ústí (přítok), průchod přidá jen ostrožnu mezi
 * řekou a potokem nad ústím potoka (`addSkeletonConfluence`); trocha černozemě v plošších
 * částech (`chernozemFlat` – Kalibrace, Černozem). Kontrola typu: plošina různě velká
 * podle losu (`plateauFits`) a od vsi na ni vede cesta vozem (`cartRouteToPlateau`).
 */
const skeletonConfluence = {
  skeletonTerrainOptions: { tributary: true },
  fordRamps: true,
  fertilityAverageMean: true,
  terrain(terrain: Terrain, ctx: PremiumPassContext): Terrain {
    return addSkeletonConfluence(terrain, riverSeed(ctx));
  },
  fertility: chernozemFlat,
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    const sites = riverSites(landscape, skeletonRiver(landscape));
    const promontory = promontoriesOf(landscape).find((p) => p.kind === 'confluence');
    if (!sites || !promontory || !plateauFits(promontory)) return null;
    if (!cartRouteToPlateau(landscape, promontory)) return null;
    const spur = promontorySiteOf(landscape, promontory);
    const [x, z] = streamPointWorld(landscape, landscape.stream.at(-1)!);
    return [...sites, { kind: 'confluence', x, z }, spur];
  },
} satisfies PremiumPass;

/**
 * Říční niva na kostře (premium-landscapes.md – Říční niva): terén mapy z kostry znovu s jediným
 * brodem a pásem meandrů se slepými rameny v široké nivě (`floodplain` – `skeleton/meanders.ts`),
 * v jádru meandru terasa pro hradiště (`addFloodplainTerrace`) a na třetině map ostrov
 * (`addFloodplainIsland`). Celá souš stojí na černozemi (`chernozemEverywhere` – Kalibrace,
 * Černozem). Prvky: řeka a brod, terasa, soutok (potok mapy ústí do řeky), na místě „brod“
 * stezka kostry přes brod (`trailRoute`; na místě „řeka“ stezka není a brod slouží vesničanům)
 * a na mapě s ostrovem ostrov a brod na užším rameni (`floodplainIslandSites`).
 */
const skeletonRiverFloodplain = {
  skeletonTerrainOptions: { singleFord: true, floodplain: true },
  fordRamps: true,
  fertilityAverageMean: true,
  terrain(terrain: Terrain, ctx: PremiumPassContext): Terrain {
    const seed = riverSeed(ctx);
    return addFloodplainIsland(
      addFloodplainTerrace(terrain, seed),
      deriveSeed(seed, 'floodplain-island'),
    );
  },
  fertility(fertility: Uint8Array, _terrain: Terrain, surface: Uint8Array): Uint8Array {
    return chernozemEverywhere(fertility, surface);
  },
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    const river = skeletonRiver(landscape);
    const sites = riverSites(landscape, river);
    const terrace = promontorySite(landscape, 'floodplain-terrace');
    const route = trailRoute(landscape);
    const mouth = landscape.stream.at(-1);
    if (!river || !sites || !terrace || route === null || !mouth) return null;
    // stezka kostry vede brodem; bez stezky brod pro vesničany
    if (route ? route.fords.length === 0 : !sites.some((s) => s.kind === 'ford')) return null;
    // Soutok: potok mapy ústí do řeky kostry (ústí na ose řeky nebo u ní).
    const joins = river.some(
      (p) =>
        length2(p.x - mouth.x, p.y - mouth.y) <= Math.max(p.halfWidthLeft, p.halfWidthRight) + 2,
    );
    const trail = route ? skeletonRouteSite(route) : undefined;
    if (!joins || trail === null) return null;
    const [x, z] = streamPointWorld(landscape, mouth);
    const island = floodplainIslandSites(landscape);
    if (island === null) return null;
    return [...sites, terrace, { kind: 'confluence', x, z }, ...(trail ? [trail] : []), ...island];
  },
} satisfies PremiumPass;

/**
 * Ostrov říční nivy (mapa s ramenem kolem ostrova – `riverArms`): prvek `island` s obrysem souše
 * a brod na užším rameni. Ostrov musí mít plochu `FLOODPLAIN_ISLAND.areaHa` a jádro nad povodní
 * aspoň `minCoreHa`, jinak null (pokus neprojde kontrolou typu); mapa bez ostrova [].
 */
function floodplainIslandSites(l: Landscape): PremiumSite[] | null {
  const arm = l.riverArms?.find((a) => a.kind === 'island');
  const course = arm ? l.rivers?.[arm.river] : undefined;
  if (!arm) return [];
  if (!course) return null;
  const water = l.surface.map((v) => (v === WATER ? 1 : 0));
  const island = floodplainIsland(water, l.heights, l.size, RIVER.depthM);
  const I = FLOODPLAIN_ISLAND;
  if (
    !island ||
    island.areaHa < I.areaHa[0] ||
    island.areaHa > I.areaHa[1] ||
    island.coreHa < I.minCoreHa
  ) {
    return null;
  }
  const outline = cellsOutline(island.cells, l);
  let cx = 0;
  let cz = 0;
  for (const i of island.cells) {
    const c = tileCenterWorld(l, i % l.size, Math.floor(i / l.size));
    cx += c.x;
    cz += c.z;
  }
  const fords = fordCenters(course).map((k): PremiumSite => {
    const [x, z] = streamPointWorld(l, course[k]!);
    return { kind: 'ford', x, z };
  });
  return [
    { kind: 'island', x: cx / island.cells.length, z: cz / island.cells.length, outline },
    ...fords,
  ];
}

/**
 * Skalní meandr na kostře (premium-landscapes.md – Skalní ostrožna v meandru
 * řeky): terén mapy z kostry znovu se zaklesnutými meandry, jediným brodem vedle velkého ohybu
 * a potokem, který ústí u brodu (`incised` – `skeleton/meanders.ts`), údolí zaříznuté do
 * vrchoviny a skalní ostrožna v jádru smyčky nejblíž brodu (`addMeanderSpur`). Prvky: řeka
 * a brod, ostrožna, soutok (potok mapy ústí do řeky pod ostrožnou), na místě „brod“ stezka
 * kostry (`trailRoute`; na místě „řeka“ stezka není a brod slouží vesničanům) a u podoby Krumlov
 * rovina města s obrysem (`town-plain`, `Promontory.town`) – jen když stezka (je-li) vede brodem,
 * brod i ústí potoka leží do `fordMaxM` / `mouthMaxM` od ostrožny (Loket `loket.fordMaxM` /
 * `mouthMaxM`), plošina Lokte má aspoň
 * `loket.minPlateauHa` a rovina Krumlova aspoň `town.minHa`. Trocha černozemě v plošších částech
 * (`chernozemFlat` – Kalibrace, Černozem).
 */
const skeletonMeanderSpur = {
  skeletonTerrainOptions: { singleFord: true, incised: true },
  fordRamps: true,
  fertilityAverageMean: true,
  terrain(terrain: Terrain, ctx: PremiumPassContext): Terrain {
    return addMeanderSpur(terrain, riverSeed(ctx));
  },
  fertility: chernozemFlat,
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    const river = skeletonRiver(landscape);
    const sites = riverSites(landscape, river);
    const spur = promontorySite(landscape, 'meander-spur');
    const route = trailRoute(landscape);
    const mouth = landscape.stream.at(-1);
    const fordPoint = river ? singleFordPoint(river) : null;
    if (!river || !sites || !spur || route === null || !mouth || !fordPoint) return null;
    const joins = river.some(
      (p) =>
        length2(p.x - mouth.x, p.y - mouth.y) <= Math.max(p.halfWidthLeft, p.halfWidthRight) + 2,
    );
    const [mx, mz] = streamPointWorld(landscape, mouth);
    const [fx, fz] = streamPointWorld(landscape, fordPoint);
    // stezka kostry (je-li) vede brodem; bez stezky brod jen pro vesničany
    const crossed =
      route === undefined ||
      route.fords.some(([x, z]) => length2(x - fx, z - fz) <= landscape.cellSizeM * 2);
    const trail = route ? skeletonRouteSite(route) : undefined;
    const form = meanderSpurForm(landscape);
    const loket = promontoriesOf(landscape).some((p) => p.form === 'loket');
    const limits = loket ? MEANDER_SPUR.loket : MEANDER_SPUR;
    if (
      !joins ||
      !crossed ||
      trail === null ||
      form === null ||
      length2(fx - spur.x, fz - spur.z) > limits.fordMaxM ||
      length2(mx - spur.x, mz - spur.z) > limits.mouthMaxM
    ) {
      return null;
    }
    return [
      ...sites,
      spur,
      { kind: 'confluence', x: mx, z: mz },
      ...(trail ? [trail] : []),
      ...form,
    ];
  },
} satisfies PremiumPass;

/**
 * Podoba skalního meandru z dat krajiny (`Promontory.form`): Loket – plošina aspoň
 * `loket.minPlateauHa`, bez dalších prvků; Krumlov – rovina města (`Promontory.town`) aspoň
 * `town.minHa` jako prvek `town-plain` s obrysem. Null = podoba chybí nebo neprojde.
 */
function meanderSpurForm(l: Landscape): PremiumSite[] | null {
  const spur = promontoriesOf(l).find((p) => p.kind === 'meander-spur');
  if (spur?.form === 'loket') {
    return spur.areaHa >= MEANDER_SPUR.loket.minPlateauHa ? [] : null;
  }
  const town = spur?.form === 'krumlov' ? spur.town : undefined;
  if (!town || town.areaHa < MEANDER_SPUR.town.minHa) return null;
  const [x, z] = cellPointWorld(l, town.center.x, town.center.y);
  return [
    {
      kind: 'town-plain',
      x,
      z,
      outline: town.outline.map((p) => cellPointWorld(l, p.x, p.y)),
    },
  ];
}

/** Průchody typů vody na kostře (prémiový průchod 2). */
export const SKELETON_WATER_PASSES = {
  confluence: skeletonConfluence,
  'river-floodplain': skeletonRiverFloodplain,
  'meander-spur': skeletonMeanderSpur,
} satisfies Partial<Record<PremiumType, PremiumPass>>;

// ── Zlatonosný potok ─────────────────────────────────────────────────────────────────────────

/**
 * Náplavy zlatonosného písku na vnitřní straně nejostřejších oblouků potoka – nejvýš velikost
 * assetu (`gold-placers`, bez assetu `GOLD_PLACERS.count[1]`), aspoň `count[0]`.
 */
export function goldPlacerSites(l: Landscape): PremiumSite[] | null {
  const most = premiumAssetSize(l, 'gold-placers') ?? GOLD_PLACERS.count[1];
  const stream = streamCenterline(l);
  const points = stream.points;
  const village = villageWorld(l);
  const window = 6;
  const apexes: number[] = [];
  for (let k = 1; k < points.length - 1; k++) {
    const turn = Math.abs(points[k]!.turn);
    if (turn < GOLD_PLACERS.minTurnRad) continue;
    let peak = true;
    for (let j = Math.max(0, k - window); j <= Math.min(points.length - 1, k + window); j++) {
      const other = Math.abs(points[j]!.turn);
      if (other > turn || (other === turn && j < k)) {
        peak = false;
        break;
      }
    }
    if (peak) apexes.push(k);
  }
  apexes.sort((a, b) => Math.abs(points[b]!.turn) - Math.abs(points[a]!.turn) || a - b);
  const sites: PremiumSite[] = [];
  for (const k of apexes) {
    if (sites.length >= most) break;
    const p = points[k]!;
    const a = points[k - 1]!;
    const b = points[k + 1]!;
    const length = length2(b.x - a.x, b.z - a.z) || 1;
    const tx = (b.x - a.x) / length;
    const tz = (b.z - a.z) / length;
    // Vnitřní strana: doleva při stočení doleva (kladné), jinak doprava.
    const s = p.turn > 0 ? 1 : -1;
    const half0 = s > 0 ? p.halfLeft : p.halfRight;
    const x = p.x - tz * s * (half0 + GOLD_PLACERS.bankM);
    const z = p.z + tx * s * (half0 + GOLD_PLACERS.bankM);
    if (!insideMap(l, x, z, GOLD_PLACERS.edgeM)) continue;
    if (length2(x - village.x, z - village.z) < GOLD_PLACERS.villageMinM) continue;
    if (sites.some((o) => length2(o.x - x, o.z - z) < GOLD_PLACERS.spacingM)) continue;
    // Musí to být opravdu vnitřní břeh oblouku u vody (jinde podle osy nejblíž jiný úsek).
    const here = stream.nearest(x, z);
    if (here.innerBend <= 0.3 || Math.abs(here.bankDistance) > GOLD_PLACERS.bankM + 3) continue;
    sites.push({ kind: 'gold-placer', x, z, outline: lens(x, z, tx, tz) });
  }
  return sites.length >= GOLD_PLACERS.count[0] ? sites : null;
}

/** Čočka náplavu podél břehu (8 vrcholů). */
function lens(x: number, z: number, tx: number, tz: number): WorldPoint[] {
  return ellipseOutline(x, z, tx, tz, GOLD_PLACERS.halfLengthM, GOLD_PLACERS.halfWidthM);
}

const goldStream = {
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    return goldPlacerSites(landscape);
  },
} satisfies PremiumPass;

/** Průchod soutoku s vlastní řekou (verze 1 – registr `PREMIUM_PASSES` v `generate.ts`). */
export const WATER_PASSES = {
  confluence,
} satisfies Partial<Record<PremiumType, PremiumPass>>;

/** Pravidlo místa assetu náplavů – dřívější typ Zlatonosný potok (`asset-passes.ts`). */
export const WATER_ASSET_PASSES = {
  'gold-placers': goldStream,
};
