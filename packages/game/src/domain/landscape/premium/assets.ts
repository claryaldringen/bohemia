import type { SkeletonSlice } from '../skeleton/types';
import type { Landscape } from '../types';
import type { PremiumType } from './types';

// Assety prémiových krajin (premium-landscapes.md – Kalibrace, Horské assety průsmyku): prvky,
// kterými generátor dorovnává hodnotu čtyř prémiových map – dřívější prémiové typy na suché mapě
// (Martin 2. 12. 2026: „Považujme za prémiové ty 4 typy“; zásoba assetů – návrh Clauda). Krajina nese **seznam svých assetů** s velikostí (`Landscape.assets`);
// rozmisťovače (vrstva překážek, prvky, ves) se ptají „má krajina asset?“ (`hasPremiumAsset`),
// ne „je to typ X?“. Kde asset leží, určí pravidlo místa assetu (`asset-passes.ts` – na průsmyku
// kopce průsmyku, jinde pravidlo dřívějšího typu); asset, který se na mapu nevejde, se nepoloží
// (`generate.ts` – „nevešel se“).

/**
 * Assety: `gold` hluboké ložisko zlata, `gold-placers` náplavy zlatonosného potoka, `iron-ore`
 * bohaté rudiště, `clay` dobrá keramická hlína, `bee-trees` brtě, `hunting-ground` honitba,
 * `quarry` lom (stavební kámen), `chernozem` úrodná černozem – jen při dorovnání průměrné mapy
 * odříznutého nováčka (Martin 2. 12. 2026: „Jinak v tomto případě mezi assety patří i úrodná
 * černozem“); u prémiových typů černozem patří k tvaru mapy (Kalibrace – Černozem,
 * `soil-forest.ts`) a do zásoby nepatří. Lužní les a doubravy asset nejsou – patří jen k nivě
 * (Martin 2. 12. 2026: „lužní les vynech - ten je jenom na nivě“ – `hasOakForest`); posvátný pramen
 * a teplé jižní svahy zanikly (Martin 2. 12. 2026: „Vynech posvátní místo - to vůbec nebudeme
 * řešit - teplé jižní svahy - až příjde víno, bude mít na jižním svahu dvojnásobný výnos než
 * jinde. Jižní svah však není asset - vytvoří se na mapě "náhodně"“).
 */
export type StockAsset =
  | 'gold'
  | 'gold-placers'
  | 'iron-ore'
  | 'clay'
  | 'bee-trees'
  | 'hunting-ground'
  | 'quarry'
  | 'chernozem';

/**
 * Asset krajiny: ze zásoby (`StockAsset` – losuje ho dorovnání), nebo z kostry – `trail` obchodní
 * stezka přes mapu na nivě a Skalním meandru na místě „brod“ (Martin 2. 12. 2026: „Ano, dejme
 * u nich stezku jako jeden z assetů“ – `skeletonAssets`); generátor ji nepokládá ani nelosuje,
 * velikost z toku karavan jejího místa (`skeletonAssets`).
 */
export type PremiumAsset = StockAsset | 'trail';

/**
 * Zásoba assetů v pevném pořadí (pořadí prvků v `premiumFeaturesOf` a zásoba losu dorovnání –
 * `assetDrawOrder`; změna seznamu přelosuje všechny prémiové mapy).
 */
export const PREMIUM_ASSETS: readonly StockAsset[] = [
  'iron-ore',
  'quarry',
  'gold',
  'hunting-ground',
  'bee-trees',
  'gold-placers',
  'clay',
  'chernozem',
];

/** Asset krajiny a jeho velikost (jednotka podle `PREMIUM_ASSET_INFO`). */
export interface PlacedPremiumAsset<A extends PremiumAsset = PremiumAsset> {
  readonly asset: A;
  readonly size: number;
}

export interface PremiumAssetInfo {
  /** Název pro hráče (dřívější typ – premium-landscapes.md, Typy krajin). */
  readonly name: string;
  /**
   * Jednotka velikosti: `share` podíl ložiska typu Hluboká ložiska zlata (1 = celé), `count`
   * počet (brtí, nejvýš náplavů), `site` jedno místo (honitba – velikost dá les), `yield` násobek
   * plánovaného výnosu (místo v krajině stejné – výnos nastaví pozdější mechanika), `ha` hektary
   * (černozem), `maps` mapy objížďky karavan za rok (stezka – `skeletonAssets`). Hodnota a meze
   * velikosti: `ASSET_VALUE` (`value.ts`).
   */
  readonly unit: 'share' | 'count' | 'site' | 'yield' | 'ha' | 'maps';
  /** Velikost, se kterou asset dával dřívější typ (návrh Clauda – do kalibrace T2b). */
  readonly size: number;
}

export const PREMIUM_ASSET_INFO: Readonly<Record<PremiumAsset, PremiumAssetInfo>> = {
  gold: { name: 'Hluboká ložiska zlata', unit: 'share', size: 1 },
  'gold-placers': { name: 'Zlatonosný potok', unit: 'count', size: 6 },
  'iron-ore': { name: 'Bohatá železná ruda', unit: 'yield', size: 1 },
  clay: { name: 'Dobrá keramická hlína', unit: 'yield', size: 1 },
  'bee-trees': { name: 'Brtě a lesní včely', unit: 'count', size: 16 },
  'hunting-ground': { name: 'Hojná zvěř a kožešiny', unit: 'site', size: 1 },
  quarry: { name: 'Stavební kámen a vápenec', unit: 'yield', size: 1 },
  chernozem: { name: 'Úrodná černozem', unit: 'ha', size: 30 },
  // velikost dá kostra (tok karavan místa) – výchozí žádná
  trail: { name: 'Obchodní stezka', unit: 'maps', size: 0 },
};

/**
 * Typy, u kterých je stezka kostry asset (Martin 2. 12. 2026: „Ano, dejme u nich stezku jako jeden
 * z assetů“): niva a Skalní meandr smějí i na řeku bez stezky (`SKELETON_PREMIUM_SLOTS`). Průsmyk
 * stezku má jako tvar typu, soutok stezku nemá.
 */
export const TRAIL_ASSET_TYPES: ReadonlySet<PremiumType> = new Set<PremiumType>([
  'river-floodplain',
  'meander-spur',
]);

/**
 * Assety z kostry mapy typu `type` (premium-landscapes.md – Kalibrace, Stezka jako asset): niva
 * a Skalní meandr na výřezu se stezkou (místo „brod“) mají obchodní stezku s velikostí z toku
 * karavan místa – Σ objížděk karavan za rok v mapách (`caravanDetourMaps`, plán mostů – Rozhodnutí
 * plánu 22; hodnota = `mapValue.trade`). Výřez bez toku (sídla uložená dřív) má velikost jako dřív
 * – objížďku úseku (`trailDetourMaps`, obchod `MERCHANTS.passesPerYear`× víc), krajina uložených
 * sídel se nemění; výřez bez objížďky (testy, vývojová stránka) 0. Na řece bez stezky ji nemají
 * a hodnotu obchodu dorovnají jiné assety. Ostatní typy a mapy žádné.
 */
export function skeletonAssets(
  type: PremiumType | undefined,
  slice: SkeletonSlice | null,
): PlacedPremiumAsset[] {
  if (type === undefined || !TRAIL_ASSET_TYPES.has(type) || !slice?.trails.length) return [];
  return [{ asset: 'trail', size: slice.caravanDetourMaps ?? slice.trailDetourMaps ?? 0 }];
}

/**
 * Malé ložisko zlata průsmyku – třetina výchozů a kamenů (premium-landscapes.md – Horské assety
 * průsmyku; dřív `PASS_GOLD.outcropShare`).
 */
const PASS_GOLD_SHARE = 1 / 3;

/**
 * Prozatímní assety typů do kalibrace T2b (premium-landscapes.md – Kalibrace, návrh Clauda – ať
 * se chování nezmění): průsmyk dnešní horské assety, niva, Skalní meandr a soutok žádné. Pořadí = pořadí prvků (rudiště, lom, zlato, honitba, brtě jako dřív).
 */
export const PROVISIONAL_ASSETS: Readonly<Record<PremiumType, readonly PlacedPremiumAsset[]>> = {
  'mountain-pass': [
    { asset: 'iron-ore', size: PREMIUM_ASSET_INFO['iron-ore'].size },
    { asset: 'quarry', size: PREMIUM_ASSET_INFO.quarry.size },
    { asset: 'gold', size: PASS_GOLD_SHARE },
    { asset: 'hunting-ground', size: PREMIUM_ASSET_INFO['hunting-ground'].size },
    { asset: 'bee-trees', size: PREMIUM_ASSET_INFO['bee-trees'].size },
  ],
  'river-floodplain': [],
  'meander-spur': [],
  confluence: [],
};

/** Asset s velikostí dřívějšího typu (`PREMIUM_ASSET_INFO`). */
export function defaultAsset(asset: PremiumAsset): PlacedPremiumAsset {
  return { asset, size: PREMIUM_ASSET_INFO[asset].size };
}

/** Má krajina asset (seznam `Landscape.assets`)? Průměrná krajina žádný. */
export function hasPremiumAsset(l: Pick<Landscape, 'assets'>, asset: PremiumAsset): boolean {
  return l.assets?.some((a) => a.asset === asset) ?? false;
}

/** Velikost assetu krajiny; krajina bez assetu null. */
export function premiumAssetSize(l: Pick<Landscape, 'assets'>, asset: PremiumAsset): number | null {
  return l.assets?.find((a) => a.asset === asset)?.size ?? null;
}

const KNOWN_ASSETS: ReadonlySet<string> = new Set<PremiumAsset>([...PREMIUM_ASSETS, 'trail']);

/** Je text známý asset (přenos do prohlížeče, URL vývojové stránky)? */
export function isPremiumAsset(value: string): value is PremiumAsset {
  return KNOWN_ASSETS.has(value);
}
