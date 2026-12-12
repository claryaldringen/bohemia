import { isLineMan } from './dynasty';
import type { FoundedFrom, LordRecord, Person, PersonRef, VillageState } from '../types';

// Rodokmen (family-tree.md – Rod – rodokmen; plán 2026-12-12-family-tree, Rozhodnutí plánu 4
// a 8): strom rodu po otcích napříč vsemi rodu – žijící členové, zemřelí jen jako spojky – a historie
// hlav rodu ze stavů vsí pro rody, které hrají už před rodokmenem. Čisté funkce, stav nemění.

/** Odkud vsi rodu vzešly: ves → `foundedFrom` (ze souhrnů všech vsí rodu, i nenačtených). */
export type FamilyLinks = ReadonlyMap<string, FoundedFrom>;

/** Ves rodokmenu: lidé, předkové, rod a přesuny mužů rodu ze stavu. */
export interface FamilyVillage {
  villageId: string;
  state: Pick<VillageState, 'people' | 'lineMoves' | 'ancestors' | 'dynasty'>;
}

/** Žijící člověk a ves, kde žije. */
export interface FamilyRelative {
  villageId: string;
  person: Person;
}

/** Řádek stromu rodu (`familyTreeOf`) v pořadí stromu – do hloubky, děti pod otcem. */
export interface FamilyTreeNode {
  /** Patro – kořen 0. */
  depth: number;
  /** Řádek otce ve výstupu; kořen null. */
  fatherIndex: number | null;
  /** Žijící člen rodu; null – zemřelý, přes kterého vede cesta k živým (spojka). */
  living: FamilyRelative | null;
  /** Jméno spojky, zná-li ho hra (`deceased`, kronika vojvodů); u žijících i jinak null. */
  name: string | null;
  /** Manželky žijícího muže rodu – hlavní první, ostatní od nejstarší. */
  wives: FamilyRelative[];
  /** Vláda tohoto člověka – index hlavy v `heads` (`familyTreeOf`); null – rodu nevládl. */
  reign: number | null;
}

/**
 * Jedna vláda hlavy rodu: den začátku a konce (null – vládne), jméno (null – bez jména) a kdo
 * vládl – ves a číslo osoby v den nástupu (totožnost napříč vsemi dá `canonicalRef`).
 */
export interface LordHistoryEntry {
  fromDay: number;
  toDay: number | null;
  name: string | null;
  lord: PersonRef;
}

/** Hlava rodu z historie pro strom: kdo vládl a jméno z historie (null – bez jména). */
export interface FamilyHead {
  lord: PersonRef;
  name: string | null;
}

/** Ves hlavy pro převod historie (`lordHistoryFromStates`). */
export interface FamilyHeadVillage {
  villageId: string;
  state: Pick<VillageState, 'foundedDay' | 'dynasty' | 'foundedFrom'>;
}

/**
 * Klíč osoby napříč vsemi rodu – ves, jejímuž číslování id patří: ve vsi založené z osadníků
 * (`foundedFrom`) patří id menší než `firstId` mateřské vsi (osadníci si nesou id, nová ves čísluje
 * za nimi), přes víc pater až k vsi, kde id vzniklo. Kruh odkazů (obranně) zastaví počet vsí.
 */
export function canonicalRef(villageId: string, id: number, links: FamilyLinks): string {
  let village = villageId;
  for (let hops = 0; hops < links.size; hops++) {
    const link = links.get(village);
    if (link === undefined || id >= link.firstId) break;
    village = link.villageId;
  }
  return `${village}:${id}`;
}

/** Přesuny mužů rodu do vsi, které přivedly člověka `personId` (od nejstaršího). */
function movesOf(village: FamilyVillage, personId: number): NonNullable<VillageState['lineMoves']> {
  return (village.state.lineMoves ?? []).filter((m) => m.personId === personId);
}

/**
 * Kdo všechno člověk je: on sám ve vsi a – přišel-li do vsi jako dosazený muž (`lineMoves`) – i ten,
 * kým byl ve vsi, odkud přišel.
 */
export function personKeys(
  person: Person,
  village: FamilyVillage,
  links: FamilyLinks,
): Set<string> {
  const keys = new Set([canonicalRef(village.villageId, person.id, links)]);
  for (const m of movesOf(village, person.id)) {
    keys.add(canonicalRef(m.fromVillageId, m.fromPersonId, links));
  }
  return keys;
}

/**
 * Klíč otce nebo matky: z člověka ve vsi, nemá-li ho, z posledního přesunu, který rodiče nese
 * (rodiče ve vsi, odkud dosazený muž přišel); neznámý – null.
 */
function parentKey(
  person: Person,
  village: FamilyVillage,
  links: FamilyLinks,
  parent: 'fatherId' | 'motherId',
): string | null {
  const own = person[parent];
  if (own !== undefined) return canonicalRef(village.villageId, own, links);
  const move = movesOf(village, person.id)
    .filter((m) => m[parent] !== undefined)
    .at(-1);
  const moved = move?.[parent];
  return move === undefined || moved === undefined
    ? null
    : canonicalRef(move.fromVillageId, moved, links);
}

/** Od nejstarší; při shodě dne narození nižší id. */
function byAge(a: FamilyRelative, b: FamilyRelative): number {
  return a.person.bornDay - b.person.bornDay || a.person.id - b.person.id;
}

/** Uzel při skládání stromu: klíč, otec (klíč), žijící člověk, jméno spojky, muž rodu. */
interface TreeNode {
  key: string;
  villageId: string;
  id: number;
  father: string | null;
  living: FamilyRelative | null;
  name: string | null;
  line: boolean;
}

/** Sourozenci od nejstaršího: oba žijící podle dne narození, jinak podle id v číslování téže vsi. */
function olderFirst(a: TreeNode, b: TreeNode): number {
  const born = a.living && b.living ? a.living.person.bornDay - b.living.person.bornDay : 0;
  if (born !== 0) return born;
  if (a.villageId === b.villageId) return a.id - b.id;
  return a.key < b.key ? -1 : 1;
}

/**
 * Strom rodu po otcích (family-tree.md – Žijící členové rodu; plán – Rozhodnutí plánu 8): všichni
 * žijící členové rodu – muži rodu po meči (`line`, bez povýšených) a žijící děti mužů rodu – každý
 * pod svým otcem; zemřelí jen jako spojky na cestě od člena nahoru (jméno z `dynasty.deceased`
 * nebo kroniky vojvodů, jinak null); u žijících mužů rodu manželky. Kdo je kdo napříč vsemi, pozná
 * podle mateřské vsi (`links`), předků vsí (`ancestors`) a přesunů mužů rodu – přesunutý muž je
 * jeden uzel. Muži rodu jsou i otcové mužů rodu a zemřelí synové mužů rodu, kteří jsou otci.
 * Výstup do hloubky, kořeny a děti od nejstaršího.
 *
 * Kmen je osa stromu (family-tree.md – Kmen): hlavy rodu z historie (`heads`) jsou muži rodu a strom
 * je ukáže vždy – i bez žijících potomků – s indexem vlády (`reign`); zemřelá hlava bez jména dostane
 * jméno z historie. Hlava, o které stav vsí nic neví (osoba mimo načtené vsi), ve stromu není.
 */
export function familyTreeOf(
  villages: readonly FamilyVillage[],
  links: FamilyLinks,
  heads: readonly FamilyHead[] = [],
): FamilyTreeNode[] {
  // přesunutý muž: klíč ve vsi, odkud přišel → klíč tam, kam přišel
  const alias = new Map<string, string>();
  for (const v of villages) {
    for (const m of v.state.lineMoves ?? []) {
      alias.set(
        canonicalRef(m.fromVillageId, m.fromPersonId, links),
        canonicalRef(v.villageId, m.personId, links),
      );
    }
  }
  const resolve = (key: string): string => {
    let k = key;
    for (let hops = 0; hops < alias.size; hops++) {
      const next = alias.get(k);
      if (next === undefined) break;
      k = next;
    }
    return k;
  };
  const nodes = new Map<string, TreeNode>();
  const nodeOf = (key: string): TreeNode => {
    const found = nodes.get(key);
    if (found) return found;
    const cut = key.lastIndexOf(':');
    const created: TreeNode = {
      key,
      villageId: key.slice(0, cut),
      id: Number(key.slice(cut + 1)),
      father: null,
      living: null,
      name: null,
      line: false,
    };
    nodes.set(key, created);
    return created;
  };
  const keyIn = (villageId: string, id: number): string =>
    resolve(canonicalRef(villageId, id, links));
  for (const v of villages) {
    for (const person of v.state.people) {
      if (person.noble) continue;
      const n = nodeOf(keyIn(v.villageId, person.id));
      n.living = { villageId: v.villageId, person };
      const father = parentKey(person, v, links, 'fatherId');
      if (father !== null) n.father = resolve(father);
      if (isLineMan(person)) n.line = true;
    }
  }
  for (const v of villages) {
    for (const a of v.state.ancestors ?? []) {
      const n = nodeOf(keyIn(v.villageId, a.id));
      if (n.father === null && a.fatherId !== undefined) n.father = keyIn(v.villageId, a.fatherId);
    }
    for (const d of v.state.dynasty?.deceased ?? []) {
      const n = nodeOf(keyIn(v.villageId, d.id));
      n.line = true;
      n.name ??= d.name;
      if (n.father === null && d.fatherId !== undefined) n.father = keyIn(v.villageId, d.fatherId);
    }
  }
  // otcové, o kterých hra ví jen číslo
  const fathers = new Set<string>();
  for (const n of [...nodes.values()]) {
    if (n.father === null) continue;
    fathers.add(n.father);
    nodeOf(n.father);
  }
  for (const v of villages) {
    for (const r of v.state.dynasty?.lords ?? []) {
      const n = nodes.get(keyIn(v.villageId, r.id));
      if (n === undefined) continue;
      n.line = true;
      if (r.name !== undefined) n.name ??= r.name;
    }
  }
  // hlavy rodu z historie, které strom zná (první vláda osoby platí)
  const reignOf = new Map<string, number>();
  heads.forEach((h, i) => {
    const key = keyIn(h.lord.villageId, h.lord.personId);
    const n = nodes.get(key);
    if (n === undefined || reignOf.has(key)) return;
    reignOf.set(key, i);
    n.line = true;
    n.name ??= h.name;
  });
  // muži rodu: nahoru po otcích, pak dolů zemřelí synové mužů rodu, kteří jsou otci
  const line = new Set<string>();
  for (const n of nodes.values()) {
    let k: string | null = n.line ? n.key : null;
    while (k !== null && !line.has(k)) {
      line.add(k);
      k = nodes.get(k)?.father ?? null;
    }
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const n of nodes.values()) {
      if (line.has(n.key) || n.living || n.father === null) continue;
      if (fathers.has(n.key) && line.has(n.father)) {
        line.add(n.key);
        changed = true;
      }
    }
  }
  const isMember = (n: TreeNode): boolean =>
    n.living !== null && (isLineMan(n.living.person) || (n.father !== null && line.has(n.father)));
  // členové, hlavy a spojky nad nimi
  const shown = new Set<string>();
  for (const n of nodes.values()) {
    if (!isMember(n) && !reignOf.has(n.key)) continue;
    let k: string | null = n.key;
    while (k !== null && !shown.has(k)) {
      shown.add(k);
      k = nodes.get(k)?.father ?? null;
    }
  }
  const children = new Map<string | null, TreeNode[]>();
  for (const key of shown) {
    const n = nodes.get(key)!;
    const parent = n.father !== null && shown.has(n.father) ? n.father : null;
    const siblings = children.get(parent);
    if (siblings) siblings.push(n);
    else children.set(parent, [n]);
  }
  const members = new Set([...shown].filter((k) => isMember(nodes.get(k)!)));
  const out: FamilyTreeNode[] = [];
  const visit = (n: TreeNode, depth: number, fatherIndex: number | null): void => {
    const index = out.length;
    out.push({
      depth,
      fatherIndex,
      living: n.living,
      name: n.living ? null : n.name,
      wives: wivesOf(n, villages, members, links),
      reign: reignOf.get(n.key) ?? null,
    });
    for (const child of (children.get(n.key) ?? []).sort(olderFirst)) {
      visit(child, depth + 1, index);
    }
  };
  for (const root of (children.get(null) ?? []).sort(olderFirst)) visit(root, 0, null);
  return out;
}

/** Manželky žijícího muže rodu ve vsi, kde žije (hlavní první); kdo je členem rodu sám, ne. */
function wivesOf(
  n: TreeNode,
  villages: readonly FamilyVillage[],
  members: ReadonlySet<string>,
  links: FamilyLinks,
): FamilyRelative[] {
  const man = n.living;
  if (man === null || !isLineMan(man.person)) return [];
  const village = villages.find((v) => v.villageId === man.villageId);
  const main = man.person.spouseId;
  return (village?.state.people ?? [])
    .filter(
      (p) =>
        p.sex === 'female' &&
        p.spouseId === man.person.id &&
        p.noble === undefined &&
        !members.has(canonicalRef(man.villageId, p.id, links)),
    )
    .map((person) => ({ villageId: man.villageId, person }))
    .sort((a, b) => Number(b.person.id === main) - Number(a.person.id === main) || byAge(a, b));
}

/** Záznamy vojvodů vsi, které skončily nejpozději dnem `untilDay` (zemřel nebo odešel). */
function endedBy(lords: readonly LordRecord[], untilDay: number): LordRecord[] {
  return lords.filter((r) => r.toDay !== undefined && r.toDay <= untilDay);
}

/**
 * Historie hlav rodu ze stavů vsí (family-tree.md – Historie hlav rodu; plán – Rozhodnutí plánu 4)
 * pro rod, který ji ještě nemá: zemřelí vojvodové mateřské vsi (`motherVillage`) do založení vsi
 * hlavy, zemřelí vojvodové vsi hlavy (`headVillage`) do začátku vlády dnešní hlavy a otevřený řádek
 * dnešní hlavy (`head` – číslo ve vsi hlavy; jméno se čte živě, proto null) od `successionDay`, jinak
 * od jejího záznamu vojvody (i uzavřeného – hlava právě zemřela a nástupnictví ji teprve uzavře),
 * jinak od založení vsi. Vojvoda mateřské vsi, který se do vsi hlavy jen přestěhoval (osadník –
 * stejné id menší než `foundedFrom.firstId`), vládne dál jedním řádkem od začátku vlády v mateřské
 * vsi (family-tree.md – Kmen: hlava, která se jen přestěhovala, vládne dál). Každý řádek nese osobu
 * – ves, kde vláda začala, a číslo v ní. Vláda kratší než den (začátek = konec) zůstane; tatáž
 * osoba se stejným dnem začátku se nezdvojí – platí pozdější řádek (dnešní hlava zůstane vždy).
 */
export function lordHistoryFromStates(input: {
  headVillage: FamilyHeadVillage;
  motherVillage: { villageId: string; state: Pick<VillageState, 'dynasty'> } | null;
  head: number;
  successionDay: number | null;
}): LordHistoryEntry[] {
  const { headVillage, motherVillage, head, successionDay } = input;
  const v = headVillage.state;
  const link = v.foundedFrom;
  const motherLords = endedBy(motherVillage?.state.dynasty?.lords ?? [], v.foundedDay);
  // záznam téhož muže v mateřské vsi – jen osadník (id z číslování mateřské vsi)
  const before = (r: LordRecord): LordRecord | undefined =>
    link !== undefined && r.id < link.firstId
      ? motherLords.filter((m) => m.id === r.id).at(-1)
      : undefined;
  const motherRef = (id: number): PersonRef => ({
    villageId: motherVillage?.villageId ?? headVillage.villageId,
    personId: id,
  });
  const refOf = (r: LordRecord): PersonRef =>
    before(r) === undefined
      ? { villageId: headVillage.villageId, personId: r.id }
      : motherRef(r.id);
  const lords = v.dynasty?.lords ?? [];
  const own = lords.filter((r) => r.id === head).at(-1);
  const start = successionDay ?? (own === undefined ? v.foundedDay : (before(own) ?? own).fromDay);
  const ownLords = endedBy(lords, start);
  const moved = new Set([...ownLords, ...(own ? [own] : [])].map(before));
  const rows: LordHistoryEntry[] = [
    ...motherLords
      .filter((m) => !moved.has(m))
      .map((m) => ({
        fromDay: m.fromDay,
        toDay: m.toDay ?? null,
        name: m.name ?? null,
        lord: motherRef(m.id),
      })),
    ...ownLords.map((r) => ({
      fromDay: (before(r) ?? r).fromDay,
      toDay: r.toDay ?? null,
      name: r.name ?? null,
      lord: refOf(r),
    })),
    {
      fromDay: start,
      toDay: null,
      name: null,
      lord: own === undefined ? { villageId: headVillage.villageId, personId: head } : refOf(own),
    },
  ];
  const same = (a: LordHistoryEntry, b: LordHistoryEntry): boolean =>
    a.fromDay === b.fromDay &&
    a.lord.villageId === b.lord.villageId &&
    a.lord.personId === b.lord.personId;
  return rows.filter((r, i) => !rows.slice(i + 1).some((later) => same(later, r)));
}
