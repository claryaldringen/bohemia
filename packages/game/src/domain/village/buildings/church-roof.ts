// Kdy kostel slouží (churches.md – Co kostel dává; plán 2026-12-10-church-attack – Otázka 5, návrh
// Clauda 10. 12. 2026): s živým knězem a se střechou. Vyhořelému kostelu (`Church.roofBurnedDay` –
// zapálil ho nepřítel) stojí zdi a kněz zůstává ve vsi, ale mše, svíčky, přijímání ani pohřby na
// hřbitůvku nejsou, dokud hráč nedá postavit novou střechu.
import type { Church, VillageState } from '../types';

/** Má kostel střechu? Vyhořelý (`roofBurnedDay`) ne. */
export function churchRoofed(church: Pick<Church, 'roofBurnedDay'>): boolean {
  return church.roofBurnedDay === undefined;
}

/**
 * Slouží kostel? Má střechu (`churchRoofed`) a živého kněze – jen takový pálí svíčky, chce víno na
 * přijímání, dává pokrytí vsi a pohřbívá na hřbitůvku.
 */
export function churchServes(
  church: Pick<Church, 'roofBurnedDay' | 'priestId'>,
  state: Pick<VillageState, 'people'>,
): boolean {
  return (
    churchRoofed(church) &&
    church.priestId !== undefined &&
    state.people.some((p) => p.id === church.priestId)
  );
}
