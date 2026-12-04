import { createRandom } from '../random';
import {
  PREMIUM_ASSETS,
  type PlacedPremiumAsset,
  type PremiumAsset,
  type StockAsset,
} from './assets';
import type { PremiumType } from './types';
import { ASSET_VALUE, assetValue, isGoldAsset, type AssetYears } from './value';

// Dorovnání prémiové mapy assety (premium-landscapes.md – Kalibrace; Martin 2. 12. 2026: „Ideálně
// na nivu“, Martin 30. 11. 2026: „Spíš by se to mělo nějak náhodně nakombinovat“): mapě pod cílem
// generátor vylosuje směs assetů, dokud rozdíl nedorovná – každá mapa jinou (vlastní seed pokusu),
// mapě nad cílem nic nebere. Zlata střídmě (strop podílu). Kde se asset položí, určí pravidlo
// místa (`asset-passes.ts`); co se nevejde, generátor vyřadí a losuje znovu bez něj
// (`landscape/generate.ts` – `calibratedLandscape`).

/**
 * Čísla dorovnání (návrh Clauda 2. 12. 2026): `goldCapShare` – zlato (náplavy a hluboké ložisko)
 * dorovná nejvýš tento podíl rozdílu, protože se na trhu mění za mince a víc zlata zvedá cenovou
 * hladinu (markets.md – Mince a cenová hladina); `toleranceKg` – rozdíl, který se už nedorovnává;
 * `overshootKg` – o kolik smí nejmenší velikost assetu rozdíl přetáhnout.
 */
export const CALIBRATION = {
  goldCapShare: 0.3,
  toleranceKg: 60,
  overshootKg: 120,
} as const;

/**
 * Assety, které se na mapě typu nelosují: černozem prémiovým typům patří k tvaru (Martin
 * 2. 12. 2026: „Jinak v tomto případě mezi assety patří i úrodná černozem“ – jen průměrná mapa
 * odříznutého nováčka). Lom se losuje všude – na nivě, Skalním meandru a soutoku se jeho stěna
 * vyhne plošině ostrožny, šíji a cestě na plošinu (`QUARRY_SPUR_CLEAR` v `deposits.ts`), průsmyk
 * má lom na svých kopcích.
 */
export function excludedAssets(type: PremiumType | undefined): PremiumAsset[] {
  return type === undefined ? [] : ['chernozem'];
}

/** Assety s celočíselnou velikostí (počet). */
const COUNT_ASSETS: ReadonlySet<PremiumAsset> = new Set(['bee-trees', 'gold-placers']);

/**
 * Pořadí losování assetů mapy – zamíchaná zásoba (Fisher–Yates ze seedu dorovnání). Obchodní
 * stezka (`trail`) v zásobě není – je jen z kostry (`skeletonAssets`).
 */
export function assetDrawOrder(seed: number): StockAsset[] {
  const random = createRandom(seed);
  const order = [...PREMIUM_ASSETS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random.next() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** Velikost zaokrouhlená na jednotku assetu (počet celý, podíl a násobek na setiny). */
function roundSize(asset: PremiumAsset, size: number): number {
  return COUNT_ASSETS.has(asset) ? Math.round(size) : Math.round(size * 100) / 100;
}

/**
 * Směs assetů, která dorovná rozdíl `gapKg` (kg obilí za rok): assety v pořadí `order`, kromě
 * vyřazených (`excluded` – nevešly se); každý v mezích velikosti (`ASSET_VALUE.sizes`, horní mez
 * smí snížit `maxSize` – kolik se ho na mapu vejde) tak velký, aby rozdíl co nejvíc zaplnil, zlato
 * jen do `goldCapShare` rozdílu. Asset, jehož nejmenší velikost by rozdíl přetáhla o víc než
 * `overshootKg`, se přeskočí. Hlubinné zlato a lom podle roků novinek mapy sídla `years`
 * (discoveries.md – Kalibrace krajiny; chybí – prostřední roky). Seznam v pevném pořadí assetů
 * (`PREMIUM_ASSETS`).
 */
export function drawAssets(
  gapKg: number,
  order: readonly StockAsset[],
  excluded: ReadonlySet<PremiumAsset> = new Set(),
  maxSize: Partial<Record<PremiumAsset, number>> = {},
  years?: AssetYears,
): PlacedPremiumAsset<StockAsset>[] {
  let left = gapKg;
  let goldLeft = gapKg * CALIBRATION.goldCapShare;
  const chosen: PlacedPremiumAsset<StockAsset>[] = [];
  for (const asset of order) {
    if (left <= CALIBRATION.toleranceKg) break;
    if (excluded.has(asset)) continue;
    const [lo, bound] = ASSET_VALUE.sizes[asset];
    const hi = Math.min(bound, maxSize[asset] ?? bound);
    if (hi < lo) continue;
    const room = isGoldAsset(asset) ? Math.min(left, goldLeft) : left;
    const unit = assetValue(asset, 1, years);
    const size = Math.min(hi, Math.max(lo, roundSize(asset, room / unit)));
    const value = assetValue(asset, size, years);
    if (value > room + CALIBRATION.overshootKg) continue;
    chosen.push({ asset, size });
    left -= value;
    if (isGoldAsset(asset)) goldLeft -= value;
  }
  return PREMIUM_ASSETS.flatMap((asset) => chosen.filter((a) => a.asset === asset));
}
