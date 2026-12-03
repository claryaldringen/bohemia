// Hodnota prémiových map a dorovnání assety (premium-landscapes.md – Kalibrace; návrh Clauda
// 2. 12. 2026): pro každý ze čtyř prémiových typů a pro průměrnou mapu změří ≥ 40 různých map
// – hodnotu mapy v kg obilí za rok po složkách (`mapValue` – úrodná půda za celou mapu, louky,
// les, voda, obrana plošiny, obchod) před dorovnáním (krajina typu bez assetů) a po něm (krajina
// generátoru s vylosovanými assety – `placedAssetsValue`), četnost assetů, zlato a čas generování.
// Výřezy kostry jsou skutečná místa kostry světa (`skeletonSlice` na mřížce světa, typ podle
// `worldSeatSlot` – průsmyk jen na stezce s dlouhou objížďkou, objížďka stezky
// `withTrailDetour`), každé jiné. Převody jsou v doméně (`premium/value.ts`). Kód hry nemění.
//
// npx tsx packages/game/scripts/measure-premium-value.ts [map na typ, výchozí 40] [--json soubor]
//   [--types river-floodplain,meander-spur@řeka,isolated,average – jen vybrané typy]

import { writeFileSync } from 'node:fs';
import {
  BandFailureError,
  CURRENT_LAYER_VERSIONS,
  generateAcceptedLandscape,
  generateLandscapeAttempt,
  PREMIUM_LAYER_VERSION,
  SKELETON_LAYER_VERSION,
  type Landscape,
  type LayerVersions,
  type PremiumType,
  type SkeletonSlice,
} from '../src/domain/landscape';
import { CALIBRATION } from '../src/domain/landscape/premium/calibrate';
import {
  assetValue,
  isGoldAsset,
  mapValue,
  mapValueTotal,
  placedAssetsValue,
  PREMIUM_VALUE,
  type MapValue,
} from '../src/domain/landscape/premium/value';
import {
  createSkeletonCache,
  skeletonSlice,
  withTrailDetour,
  worldSeatSlot,
  type SeatSlot,
} from '../src/domain/world';

// ---------------------------------------------------------------------------------------------
// Výběr map – skutečná místa kostry světa
// ---------------------------------------------------------------------------------------------

/** Výchozí seed světa vývoje (`DEFAULT_WORLD_SEED`, packages/server/src/world.ts). */
const WORLD_SEED = 500_001;
/**
 * Měřené případy – typ a místo kostry (`SKELETON_PREMIUM_SLOTS`): niva a Skalní meandr na brodu
 * (se stezkou) i na řece bez stezky (`@řeka` – bez obchodu, Martin 2. 12. 2026: „Ano, dejme u nich
 * stezku jako jeden z assetů“); soutok i na řece v ohybu (`@ohyb` – místo ohybu jen pro soutok,
 * `worldSeatSlot`).
 */
const SLOT_OF: Record<string, SeatSlot> = {
  'mountain-pass': 'trail',
  'river-floodplain': 'ford',
  'meander-spur': 'ford',
  confluence: 'river',
  'confluence@ohyb': 'bend',
  'river-floodplain@řeka': 'river',
  'meander-spur@řeka': 'river',
};
const TYPES: readonly string[] = Object.keys(SLOT_OF);

/** Typ prémie měřeného případu (před „@“). */
function premiumOf(key: string): PremiumType {
  return key.split('@')[0] as PremiumType;
}

interface Place {
  readonly cell: { x: number; y: number };
  readonly slice: SkeletonSlice;
}

/** Různé výřezy pro každé místo kostry – procházka mřížkou světa v rozházeném pořadí. */
function samplePlaces(perSlot: number): Record<SeatSlot, Place[]> {
  const cache = createSkeletonCache(WORLD_SEED);
  const out: Record<SeatSlot, Place[]> = { dry: [], river: [], bend: [], ford: [], trail: [] };
  const seen = new Set<string>();
  const span = 400;
  for (let i = 0; i < span * span; i++) {
    // rozházené pořadí (multiplikativní hash), ať vzorek není z jednoho kraje
    const k = (i * 2654435761) % (span * span);
    const cell = { x: (k % span) - span / 2, y: Math.floor(k / span) - span / 2 };
    const slice = skeletonSlice(WORLD_SEED, cell, cache);
    // jako hra: průsmyk jen na místo stezky s dlouhou objížďkou (`worldSeatSlot`)
    const slot = worldSeatSlot(WORLD_SEED, cell, slice);
    if (!slice || !slot || slot === 'dry' || out[slot].length >= perSlot) continue;
    const key = JSON.stringify(slice);
    if (seen.has(key)) continue;
    seen.add(key);
    out[slot].push({ cell, slice });
    if ((['river', 'bend', 'ford', 'trail'] as const).every((s) => out[s].length >= perSlot)) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Běh
// ---------------------------------------------------------------------------------------------

interface Row {
  readonly type: string;
  readonly seed: number;
  readonly before: MapValue;
  readonly beforeTotal: number;
  readonly afterTotal: number;
  readonly assets: readonly { asset: string; size: number; value: number }[];
  readonly assetsKg: number;
  readonly goldKg: number;
  readonly detourMaps: number | null;
  readonly generateMs: number;
  readonly valueMs: number;
}

function measure(
  type: string,
  seed: number,
  versions: LayerVersions,
  premium: PremiumType | undefined,
  slice: SkeletonSlice | null,
): Row {
  const t0 = performance.now();
  const accepted = generateAcceptedLandscape(seed, versions, premium, slice);
  const generateMs = performance.now() - t0;
  const landscape: Landscape = accepted.landscape;
  // krajina před dorovnáním – typ (nebo průměrná mapa odříznutého nováčka) bez assetů
  const bare =
    premium === undefined && versions.premium === undefined
      ? landscape
      : generateLandscapeAttempt(accepted.seed, versions, premium, slice, []);
  const t1 = performance.now();
  const before = mapValue(bare);
  const valueMs = performance.now() - t1;
  const after = bare === landscape ? before : mapValue(landscape);
  const assetsKg = placedAssetsValue(landscape);
  const assets = (landscape.assets ?? []).map(({ asset, size }) => ({
    asset,
    size,
    value: assetValue(asset, size),
  }));
  const goldKg = assets.filter((a) => isGoldAsset(a.asset)).reduce((s, a) => s + a.value, 0);
  return {
    type,
    seed: accepted.seed,
    before,
    beforeTotal: mapValueTotal(before),
    afterTotal: mapValueTotal(after) + assetsKg,
    assets,
    assetsKg,
    goldKg,
    detourMaps: slice?.trailDetourMaps ?? null,
    generateMs,
    valueMs,
  };
}

const count = Number(process.argv[2] ?? 40);
const jsonArg = process.argv.indexOf('--json');
const jsonPath = jsonArg >= 0 ? process.argv[jsonArg + 1] : undefined;
const started = performance.now();
const places = samplePlaces(2 * count);
/** Výřezy, na kterých typ pásmem neprošel (16 pokusů). */
const failed: Record<string, number> = {};
const results: Row[] = [];
const skeletonVersions: LayerVersions = {
  ...CURRENT_LAYER_VERSIONS,
  skeleton: SKELETON_LAYER_VERSION,
  premium: PREMIUM_LAYER_VERSION,
};
const typesArg = process.argv.indexOf('--types');
const only = typesArg >= 0 ? process.argv[typesArg + 1]!.split(',') : null;
for (const type of TYPES) {
  if (only && !only.includes(type)) continue;
  const list = places[SLOT_OF[type]!];
  let done = 0;
  for (let i = 0; i < list.length && done < count; i++) {
    const place = list[i]!;
    const slice = withTrailDetour(place.slice, WORLD_SEED, place.cell);
    try {
      results.push(measure(type, i + 1, skeletonVersions, premiumOf(type), slice));
    } catch (error) {
      // výřez, na kterém typ pásmem neprojde (hra ho na takové místo nedá) – přeskočit
      if (!(error instanceof BandFailureError)) throw error;
      failed[type] = (failed[type] ?? 0) + 1;
      continue;
    }
    done++;
  }
}
for (let i = 0; i < (only && !only.includes('average') ? 0 : count); i++) {
  results.push(measure('průměrná', i + 1, CURRENT_LAYER_VERSIONS, undefined, null));
}

// odříznutý nováček (newcomers.md – Odříznutá krajina): průměrná mapa s `premium: 2` bez typu,
// dorovnaná assety (Martin 2. 12. 2026)
for (let i = 0; i < (only && !only.includes('isolated') ? 0 : count); i++) {
  const versions: LayerVersions = { ...CURRENT_LAYER_VERSIONS, premium: PREMIUM_LAYER_VERSION };
  results.push(measure('odříznutý', 1000 + i, versions, undefined, null));
}

const q = (values: number[], at: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(at * sorted.length))]!;
};
const fmt = (v: number): string =>
  Number.isFinite(v) ? Math.round(v).toLocaleString('cs-CZ') : '∞';
const cell3 = (values: number[]): string =>
  `${fmt(q(values, 0.5))} (${fmt(q(values, 0.1))}–${fmt(q(values, 0.9))})`;

console.log(
  `Hodnota mapy v kg obilí za rok – medián (10.–90. percentil), ${count} map na typ; ` +
    `cíl ${fmt(PREMIUM_VALUE.targetKg)}, strop zlata ${CALIBRATION.goldCapShare * 100} %`,
);
const COLS: [string, (v: Row) => number][] = [
  ['pole ha', (v) => v.before.fieldHa],
  ['úrodnost', (v) => v.before.meanFertility],
  ['půda', (v) => v.before.land],
  ['louky', (v) => v.before.meadows],
  ['les', (v) => v.before.forest],
  ['voda', (v) => v.before.water],
  ['obrana', (v) => v.before.defense],
  ['obchod', (v) => v.before.trade],
  ['před', (v) => v.beforeTotal],
  ['assety', (v) => v.assetsKg],
  ['po', (v) => v.afterTotal],
  ['zlato', (v) => v.goldKg],
  ['assetů', (v) => v.assets.length],
  ['generace ms', (v) => v.generateMs],
  ['hodnota ms', (v) => v.valueMs],
];
for (const type of [...TYPES, 'odříznutý', 'průměrná']) {
  const rows = results.filter((r) => r.type === type);
  if (rows.length === 0) continue;
  console.log(`\n${type} (${rows.length} map)`);
  for (const [name, f] of COLS) console.log(`  ${name.padEnd(14)} ${cell3(rows.map(f))}`);
  if (type === 'průměrná') continue;
  const freq = new Map<string, { n: number; sizes: number[] }>();
  for (const r of rows) {
    for (const a of r.assets) {
      const e = freq.get(a.asset) ?? { n: 0, sizes: [] };
      e.n++;
      e.sizes.push(a.size);
      freq.set(a.asset, e);
    }
  }
  const parts = [...freq.entries()].map(
    ([a, e]) => `${a} ${e.n}× (velikost ${q(e.sizes, 0.5).toFixed(2)})`,
  );
  console.log(`  četnost        ${parts.join(', ') || '–'}`);
  const gap = rows.map((r) => Math.abs(r.afterTotal - PREMIUM_VALUE.targetKg));
  console.log(
    `  |po − cíl|     ${cell3(gap)}; pod cílem o víc než 500 kg: ${rows.filter((r) => r.afterTotal < PREMIUM_VALUE.targetKg - 500).length}`,
  );
}
const niva = results.filter((r) => r.type === 'river-floodplain').map((r) => r.beforeTotal);
console.log(`\nMedián nivy před dorovnáním (cíl): ${fmt(q(niva, 0.5))} kg obilí za rok`);
console.log(`Výřezy bez přijaté krajiny (přeskočené): ${JSON.stringify(failed)}`);
console.log(`Hotovo za ${((performance.now() - started) / 1000).toFixed(0)} s.`);
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(results, null, 1));
