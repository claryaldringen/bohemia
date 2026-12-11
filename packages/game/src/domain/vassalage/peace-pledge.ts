// Druh útoku (groups.md – Rozhodnutí Martina 15–19; Doplnění při Úloze B13): útok skupiny na lidi
// jiného rodu je buď **cizí** (`outside`), mezi **vazaly téhož pána** (`fellows` – slib míru),
// **uvnitř rodu** na vojvodu jiné vsi rodu (`inside` – odtržení), nebo na **vlastní ves hráčova
// muže** (`own` – boj bez války). Čistá doména bez I/O; případ pak řeší use-casy.

export type AttackCase = 'outside' | 'fellows' | 'inside' | 'own';

export interface AttackFacts {
  attackerHouseId: string;
  defenderHouseId: string;
  /**
   * Je vojvodou napadené vsi hlava rodu (jeho vlastní ves a jeho lidé)? Ves neznámá (starý zápis
   * útoku bez `defenderVillageId`) a lidé bez vsi = true.
   */
  defenderVillageLordIsHead: boolean;
  /** Nejbližší společný pán rodů útočníka a napadeného (`commonLord`); null – žádný. */
  commonLordId: string | null;
}

/** Rozliší druh útoku (Rozhodnutí plánu 1 – plán 2026-12-11-peace-pledge). */
export function classifyAttack(facts: AttackFacts): AttackCase {
  if (facts.defenderHouseId === facts.attackerHouseId) {
    return facts.defenderVillageLordIsHead ? 'own' : 'inside';
  }
  return facts.commonLordId === null ? 'outside' : 'fellows';
}

/** Živé vazalství jen s rody (`Vassalage` z portu to splňuje). */
export interface LordEdge {
  lordHouseId: string;
  vassalHouseId: string;
}

/**
 * Pán, kterého mají rody `a` a `b` společného, z živých vazalství obou (dostane se nejbližší
 * v pořadí pánů rodu `a`); null – žádný. Rod není svým vlastním pánem.
 */
export function commonLord(
  edgesOfA: readonly LordEdge[],
  edgesOfB: readonly LordEdge[],
  a: string,
  b: string,
): string | null {
  const lordsOf = (edges: readonly LordEdge[], house: string): string[] =>
    edges.filter((v) => v.vassalHouseId === house).map((v) => v.lordHouseId);
  const bs = new Set(lordsOf(edgesOfB, b));
  return lordsOf(edgesOfA, a).find((l) => bs.has(l)) ?? null;
}
