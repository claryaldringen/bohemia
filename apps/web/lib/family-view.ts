import type { FamilyMember, FamilyPerson, FamilyReign, FamilyTreeData } from '@bohemia/game';
import { personPortrait, type PersonPortraitIcon } from './person-view';

// Pohled na rodokmen v záložce Rod (family-tree.md – Rod – rodokmen, Rozhraní; plán
// 2026-12-12-family-tree – Rozhodnutí plánu 16): roky a věky spočítal use-case `familyTree`, tady
// se jen skládají do popisků, portrétů a čar stromu. Bez vsi a bez vztahu k dnešní hlavě.

/** Žijící člověk stromu: portrét podle věku a pohlaví a věk; popisek jen jméno (null – bez jména). */
export interface FamilyPersonView {
  icon: PersonPortraitIcon;
  age: number;
}

/** Manželka muže rodu – jako člověk stromu s popiskem jménem. */
export interface FamilyWifeView extends FamilyPersonView {
  label: string | null;
}

/**
 * Čára jednoho sloupce odsazení: svislice předka, který má ještě mladšího sourozence (`pipe`), prázdno
 * (`blank`), odbočka k dítěti, po němž přijde další (`tee`), a k poslednímu dítěti (`last`).
 */
export type FamilyGuide = 'pipe' | 'blank' | 'tee' | 'last';

/**
 * Řádek stromu: žijící člen rodu (`living`), zemřelá hlava rodu (`head`) nebo zemřelý, přes kterého
 * vede cesta k živým (`connector` – zašedlý).
 */
export interface FamilyRowView {
  kind: 'living' | 'head' | 'connector';
  depth: number;
  /** Čáry sloupců odsazení – jeden na patro (kořen žádný). */
  guides: FamilyGuide[];
  /** Žijící – portrét a věk; zemřelý null. */
  person: FamilyPersonView | null;
  /** Roky vlády „531–558“ / „558–“; kdo nevládl, null. */
  reign: string | null;
  /** Popisek (Tooltip) – jméno, u hlav s roky vlády; null – bez jména. */
  label: string | null;
  /** Dnešní hlava rodu (praporec). */
  lord: boolean;
  /** Senior rodu (stolec). */
  senior: boolean;
  wives: FamilyWifeView[];
}

/** Hlava, kterou strom nezná – řada nad stromem. */
export interface FamilyUnknownHeadView {
  reign: string;
  label: string;
}

export interface FamilyView {
  unknownHeads: FamilyUnknownHeadView[];
  rows: FamilyRowView[];
}

/** Roky vlády jako čísla: „531–558“, dnešní hlava „558–“. */
export function reignYears(reign: FamilyReign): string {
  return `${reign.fromYear}–${reign.toYear ?? ''}`;
}

/** Popisek hlavy: „Bořivoj, vládl 531–558“ / „Vratislav, vládne od 558“ / bez jména „Vládl 531–558“. */
function headLabel(name: string | null, reign: FamilyReign): string {
  const ruled =
    reign.toYear === null
      ? `vládne od ${reign.fromYear}`
      : `vládl ${reign.fromYear}–${reign.toYear}`;
  return name !== null ? `${name}, ${ruled}` : ruled.charAt(0).toUpperCase() + ruled.slice(1);
}

/** Portrét podle věku a pohlaví; pohlaví neznámé (stav před příbuzenstvím) – `fallback`. */
function personOf(person: FamilyPerson, fallback: 'male' | 'female'): FamilyPersonView {
  return {
    icon: personPortrait({ age: person.age, sex: person.sex ?? fallback }),
    age: person.age,
  };
}

/**
 * Čáry stromu: sloupce předků převezme od otce (svislice, má-li otec mladšího sourozence), vlastní
 * sloupec je odbočka – poslední dítě otce `last`, jinak `tee`.
 */
function guidesOf(tree: readonly FamilyMember[]): FamilyGuide[][] {
  // poslední dítě otce – odzadu první výskyt otce
  const last: boolean[] = [];
  const seen = new Set<number | null>();
  for (let i = tree.length - 1; i >= 0; i--) {
    const fatherIndex = tree[i]?.fatherIndex ?? null;
    last[i] = !seen.has(fatherIndex);
    seen.add(fatherIndex);
  }
  const out: FamilyGuide[][] = [];
  tree.forEach((m, i) => {
    const father = m.fatherIndex === null ? undefined : tree[m.fatherIndex];
    if (m.fatherIndex === null || father === undefined) {
      out.push([]);
      return;
    }
    const above: FamilyGuide[] =
      father.depth === 0
        ? []
        : [...(out[m.fatherIndex] ?? []).slice(0, -1), last[m.fatherIndex] ? 'blank' : 'pipe'];
    out.push([...above, last[i] ? 'last' : 'tee']);
  });
  return out;
}

/** Pohled na rodokmen z dat use-casu `familyTree`. */
export function familyView(data: FamilyTreeData): FamilyView {
  const guides = guidesOf(data.tree);
  return {
    unknownHeads: data.unknownHeads.map((h) => ({
      reign: reignYears(h.reign),
      label: headLabel(h.name, h.reign),
    })),
    rows: data.tree.map((m, i): FamilyRowView => {
      const name = m.living ? m.living.name : m.name;
      return {
        kind: m.living ? 'living' : m.reign ? 'head' : 'connector',
        depth: m.depth,
        guides: guides[i] ?? [],
        person: m.living ? personOf(m.living, 'male') : null,
        reign: m.reign ? reignYears(m.reign) : null,
        label: m.reign ? headLabel(name, m.reign) : name,
        lord: m.living !== null && m.reign !== null && m.reign.toYear === null,
        senior: m.senior,
        wives: m.wives.map((w) => ({ ...personOf(w, 'female'), label: w.name })),
      };
    }),
  };
}
