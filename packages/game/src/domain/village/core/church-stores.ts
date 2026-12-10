import { churchServes } from '../buildings/church-roof';
import { WINE } from '../rules';
import { communionNeedL, drinkingNeedL } from '../trade/wine-need';
import type { VillageState } from '../types';
import { churchCandleKgPerYear, waxNeedKg } from '../wares/candles';

// Svíčky a víno v kostele (plán 2026-12-10-church-attack – Otázka 1, návrh Clauda 10. 12. 2026:
// „jako u domu podle toho, kdo co spotřebuje – v kostele jsou 2 kg svíček a 10 l vína; zbytek je
// ve dvorci a v domech“). Zásoba vosku a vína vsi je jedno číslo; kostel z ní drží díl podle své
// roční spotřeby – svíčky podle `waxNeedKg` (kostely a dvorec), víno podle přijímání proti pití
// (`communionNeedL`, `drinkingNeedL`). Domy mají víno bez dílu kostelů (`houseShares`), takže víno
// kostelů a domů dá dohromady víno vsi. Plenění i požár kostela berou zásoby kostela odsud.

/** Svíčky (kg vosku) a víno (l) v kostele. */
export interface ChurchStock {
  waxKg: number;
  wineL: number;
}

const NONE: ChurchStock = { waxKg: 0, wineL: 0 };

/**
 * Podíl vína vsi ve všech kostelech (0–1) ke dni `day`: přijímání kostelů, které slouží
 * (`communionNeedL`) ÷ (přijímání + roční pití lidí – `drinkingNeedL`). Bez sloužícího kostela 0.
 */
export function churchWineShare(state: VillageState, day: number): number {
  const communion = communionNeedL(state);
  if (!(communion > 0)) return 0;
  return communion / (communion + Math.max(0, drinkingNeedL(state, day)));
}

/**
 * Svíčky a víno kostela `churchId` ke dni `day`: vosk vsi × roční svíčky kostela ÷ roční svíčky
 * vsi (`waxNeedKg` – kostely a dvorec), víno vsi × přijímání kostela (`WINE.communionLPerYear`)
 * ÷ (přijímání všech kostelů + pití). Kostel, který neslouží (bez kněze či bez střechy –
 * `churchServes`), ani neznámý nedrží nic.
 */
export function churchStock(state: VillageState, day: number, churchId: number): ChurchStock {
  const church = state.churches?.find((c) => c.id === churchId);
  if (church === undefined || !churchServes(church, state)) return { ...NONE };
  const need = waxNeedKg(state);
  const candles = need.churchKg + need.manorKg;
  const wine = communionNeedL(state) + Math.max(0, drinkingNeedL(state, day));
  return {
    waxKg:
      candles > 0
        ? (Math.max(0, state.wares?.waxKg ?? 0) * churchCandleKgPerYear(church)) / candles
        : 0,
    wineL: wine > 0 ? (Math.max(0, state.wineL ?? 0) * WINE.communionLPerYear) / wine : 0,
  };
}
