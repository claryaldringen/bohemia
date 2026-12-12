/** Hrana sítě vazalství: pán a vazal (strany jsou rody – `house.id`). */
export interface VassalEdge {
  lordHouseId: string;
  vassalHouseId: string;
}

/**
 * Vzájemné vazalství: nová přísaha `lord` → `vassal` je zakázaná, když už `vassal` je pánem
 * `lord` (vassalage.md – Síť dohod; Martin: „Anu, udělej to, jak říkáš“). Zakázané je jen
 * **přímé** vzájemné vazalství; delší kruhy přes víc rodů (A → B → C → A) zakázané nejsou.
 */
export function wouldBeMutual(edges: readonly VassalEdge[], lord: string, vassal: string): boolean {
  return edges.some((e) => e.lordHouseId === vassal && e.vassalHouseId === lord);
}

/** Směr stromu vazalů: dolů k vazalům, nebo nahoru k pánům. */
export type TreeDirection = 'above' | 'below';

/** Sousedé rodů o patro dál ve směru stromu (vazalové dolů, páni nahoru), v pořadí hran. */
function stepsOf(edges: readonly VassalEdge[], direction: TreeDirection): Map<string, string[]> {
  const steps = new Map<string, string[]>();
  for (const e of edges) {
    const from = direction === 'below' ? e.lordHouseId : e.vassalHouseId;
    const to = direction === 'below' ? e.vassalHouseId : e.lordHouseId;
    const list = steps.get(from);
    if (list) list.push(to);
    else steps.set(from, [to]);
  }
  return steps;
}

/** Rody, ke kterým od rodu vede cesta ve směru stromu, každý jednou, od nejbližších. */
function reach(edges: readonly VassalEdge[], houseId: string, direction: TreeDirection): string[] {
  const steps = stepsOf(edges, direction);
  const seen = new Set<string>();
  const result: string[] = [];
  let frontier: string[] = [houseId];
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const v of steps.get(id) ?? []) {
        if (seen.has(v)) continue;
        seen.add(v);
        result.push(v);
        next.push(v);
      }
    }
    frontier = next;
  }
  return result;
}

/**
 * Strom pod rodem: všichni, ke kterým od rodu vede cesta dolů po dohodách (vazalové, jejich
 * vazalové atd.), každý jednou, v pořadí od nejbližších. Kruh se ukáže jednou a dál nepokračuje;
 * kořen je ve výsledku jen tehdy, když se k němu cesta vrací kruhem (návrh Clauda).
 */
export function treeBelow(edges: readonly VassalEdge[], houseId: string): string[] {
  return reach(edges, houseId, 'below');
}

/**
 * Strom nad rodem – zrcadlo `treeBelow`: páni rodu, jejich páni atd. až k rodům bez pána, každý
 * jednou, od nejbližších; kořen jen tehdy, když se k němu cesta vrací kruhem.
 */
export function treeAbove(edges: readonly VassalEdge[], houseId: string): string[] {
  return reach(edges, houseId, 'above');
}

/**
 * Celá souvislá síť kolem rodů (nahoru i dolů po dohodách, bez ohledu na směr), každý rod
 * jednou; zadané rody jsou součástí výsledku, v pořadí od nich.
 */
export function treeAround(edges: readonly VassalEdge[], houseIds: readonly string[]): string[] {
  const neighbours = new Map<string, string[]>();
  const link = (a: string, b: string): void => {
    const list = neighbours.get(a);
    if (list) list.push(b);
    else neighbours.set(a, [b]);
  };
  for (const e of edges) {
    link(e.lordHouseId, e.vassalHouseId);
    link(e.vassalHouseId, e.lordHouseId);
  }
  const seen = new Set<string>();
  const result: string[] = [];
  let frontier: string[] = [];
  for (const id of houseIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    frontier.push(id);
  }
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const n of neighbours.get(id) ?? []) {
        if (seen.has(n)) continue;
        seen.add(n);
        result.push(n);
        next.push(n);
      }
    }
    frontier = next;
  }
  return result;
}

/** Výskyt rodu ve stromu vazalů (family-tree.md – Vazalové – strom vazalů). */
export interface VassalTreeNode {
  houseId: string;
  /** 1 = přímý vazal (dolů), resp. přímý pán (nahoru), 2 = o patro dál… */
  depth: number;
  /** Rod o patro blíž kořeni, se kterým má uzel dohodu: pán uzlu (dolů), resp. vazal (nahoru). */
  parentHouseId: string;
  /** Rod je ve stromu rozvinutý jinde blíž kořeni (nebo je to kořen přes kruh) – tady ne. */
  repeat?: true;
}

/**
 * Celý strom vazalů od rodu po patrech, bez meze hloubky (Martin 12. 12. 2026: „Celý strom“):
 * dolů vazalové až k rodům bez vazalů, nahoru páni až k rodům bez pána. Každá dohoda je jeden
 * výskyt – rod pod dvěma rody stromu je tu dvakrát; rozvine se jen první výskyt (nejblíž kořeni,
 * při shodě podle pořadí hran), další a kořen přes kruh nesou `repeat` (návrh Clauda). Výskytů je
 * nejvýš tolik, kolik je hran, takže strom je konečný i s kruhy.
 */
export function vassalTree(
  edges: readonly VassalEdge[],
  houseId: string,
  direction: TreeDirection,
): VassalTreeNode[] {
  const steps = stepsOf(edges, direction);
  const expanded = new Set<string>([houseId]);
  const result: VassalTreeNode[] = [];
  let frontier: string[] = [houseId];
  for (let depth = 1; frontier.length > 0; depth++) {
    const next: string[] = [];
    for (const parent of frontier) {
      for (const id of steps.get(parent) ?? []) {
        if (expanded.has(id)) {
          result.push({ houseId: id, depth, parentHouseId: parent, repeat: true });
          continue;
        }
        expanded.add(id);
        result.push({ houseId: id, depth, parentHouseId: parent });
        next.push(id);
      }
    }
    frontier = next;
  }
  return result;
}
