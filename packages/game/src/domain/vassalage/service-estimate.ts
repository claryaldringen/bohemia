import { createRandom, deriveSeed } from '../landscape/random';
import { SERVICE_ESTIMATE } from './rules-vassalage';

// Odhad mužů schopných služby (groups.md – 12j; Martin 8. 12. 2026: „Tak já vidím, že jich má
// schopných třeba 6 - 8, takže pokud po něm budu chtít 3, přivede tři. Pokud vyberu maximum, tak
// přivede vše co může - ukáže se třeba, že má 9 bojeschopných mužů“). Pán u cizího rodu nevidí
// přesné číslo, jen rozpětí; vlastní rod hráč vidí přesně.

/** Rozpětí mužů schopných služby („6–8“); skutečnost je uvnitř, nebo o jednoho mimo. */
export interface ServiceEstimate {
  low: number;
  high: number;
}

/**
 * Odhad počtu `actual` – stálý pro dvojici pán `viewerHouseId` × rod `houseId` v herním roce `year`
 * (`SERVICE_ESTIMATE`): šířka `max(minWidth, round(actual × widthShare))`; los ze seedu dvojice
 * a roku napřed rozhodne, zda je skutečnost mimo (o jednoho pod nebo nad rozpětím), jinak kde
 * v rozpětí leží. Dolní kraj nejméně 0.
 */
export function serviceEstimate(
  actual: number,
  key: { viewerHouseId: string; houseId: string; year: number },
): ServiceEstimate {
  const n = Math.max(0, Math.floor(actual));
  const width = Math.max(SERVICE_ESTIMATE.minWidth, Math.round(n * SERVICE_ESTIMATE.widthShare));
  const rng = createRandom(
    deriveSeed(0, `service-estimate:${key.viewerHouseId}:${key.houseId}:${key.year}`),
  );
  const roll = rng.next();
  const at = rng.next();
  let low: number;
  if (roll < SERVICE_ESTIMATE.outside / 2) low = n + 1;
  else if (roll < SERVICE_ESTIMATE.outside) low = n - 1 - width;
  else low = n - Math.min(width, Math.floor(at * (width + 1)));
  low = Math.max(0, low);
  return { low, high: low + width };
}
