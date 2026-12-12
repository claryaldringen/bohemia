import { describe, expect, it } from 'vitest';
import {
  canonicalRef,
  familyTreeOf,
  lordHistoryFromStates,
  personKeys,
  type FamilyHeadVillage,
  type FamilyLinks,
  type FamilyTreeNode,
  type FamilyVillage,
} from '../family-tree';
import type { FoundedFrom, LineMove, LordRecord, Person, PersonRef } from '../../types';
import { DAY, kin, type KinSpec } from '../../__tests__/kin-fixtures';

// Rodokmen (family-tree.md – Rod – rodokmen; plán 2026-12-12-family-tree – Úloha 3): strom rodu
// po otcích napříč vsemi rodu a historie hlav rodu ze stavů vsí.

/** Ves rodokmenu s lidmi a přesuny mužů rodu. */
function fv(villageId: string, people: KinSpec[], lineMoves?: LineMove[]): FamilyVillage {
  return {
    villageId,
    state: { people: people.map((p) => kin(p)), ...(lineMoves ? { lineMoves } : {}) },
  };
}

const NO_LINKS: FamilyLinks = new Map();

/** Odkaz na osobu ve vsi. */
const ref = (villageId: string, personId: number): PersonRef => ({ villageId, personId });

/** Značka vlády uzlu (index hlavy v historii). */
const reignMark = (n: FamilyTreeNode | undefined): string =>
  n?.reign === null || n === undefined ? '' : ` ⟨${n.reign}⟩`;

describe('canonicalRef a personKeys', () => {
  it('id menší než firstId vsi syna patří mateřské vsi (i přes víc pater), větší vsi samé', () => {
    const links: FamilyLinks = new Map([
      ['S', { villageId: 'V', firstId: 50 }],
      ['V', { villageId: 'G', firstId: 20 }],
    ]);
    expect(canonicalRef('S', 60, links)).toBe(canonicalRef('S', 60, NO_LINKS));
    expect(canonicalRef('S', 30, links)).toBe(canonicalRef('V', 30, links));
    expect(canonicalRef('S', 10, links)).toBe(canonicalRef('G', 10, links));
    expect(canonicalRef('S', 10, links)).not.toBe(canonicalRef('X', 10, links));
  });

  it('dosazený muž je i tím, kým byl ve vsi, odkud přišel', () => {
    const y = fv(
      'Y',
      [{ id: 500, age: 30, sex: 'male' }],
      [{ fromVillageId: 'V', fromPersonId: 12, personId: 500, day: DAY - 10 }],
    );
    const keys = personKeys(y.state.people[0]!, y, NO_LINKS);
    expect(keys.has(canonicalRef('Y', 500, NO_LINKS))).toBe(true);
    expect(keys.has(canonicalRef('V', 12, NO_LINKS))).toBe(true);
    expect(keys.size).toBe(2);
  });
});

/** Strom jako řádky: odsazení podle patra, žijící `ves:id`, spojka `†jméno` (`†?` bez jména), manželky `+ves:id`. */
function shape(nodes: readonly FamilyTreeNode[]): string[] {
  return nodes.map(
    (n) =>
      '  '.repeat(n.depth) +
      (n.living ? `${n.living.villageId}:${n.living.person.id}` : `†${n.name ?? '?'}`) +
      n.wives.map((w) => ` +${w.villageId}:${w.person.id}`).join(''),
  );
}

/** Muž rodu po meči. */
const line = (spec: KinSpec): Person => ({ ...kin(spec), line: true });

/**
 * Ves V: děd 2 (vojvoda, zemřel), otec hlavy 5, strýc 7 (pojmenovaný zemřelý muž rodu) a strýc 8
 * (bez jména) zemřeli; hlava 10 se dvěma manželkami, děti, vnuk, sourozenci, teta, bratranec,
 * sestřenice, synovec – a lidé, kteří do stromu nepatří.
 */
function clan(): FamilyVillage {
  return {
    villageId: 'V',
    state: {
      people: [
        kin({ id: 6, age: 60, sex: 'female' }),
        line({ id: 10, age: 40, sex: 'male', father: 5, mother: 6, spouse: 20 }),
        kin({ id: 20, age: 30, sex: 'female', spouse: 10 }),
        kin({ id: 21, age: 35, sex: 'female', spouse: 10 }),
        line({ id: 30, age: 20, sex: 'male', father: 10, mother: 20, spouse: 35 }),
        kin({ id: 35, age: 19, sex: 'female', spouse: 30 }),
        line({ id: 40, age: 1, sex: 'male', father: 30, mother: 35 }),
        kin({ id: 31, age: 9, sex: 'female', father: 10, mother: 21 }),
        // nevlastní bratr (jiná matka) a sestra
        line({ id: 12, age: 30, sex: 'male', father: 5, mother: 3 }),
        kin({ id: 13, age: 45, sex: 'female', father: 5, mother: 6, spouse: 50 }),
        // teta a její dítě (otcem je vesničan – patří jeho rodu)
        kin({ id: 14, age: 55, sex: 'female', father: 2, spouse: 50 }),
        kin({ id: 41, age: 20, sex: 'male', father: 50, mother: 14 }),
        // bratranec, sestřenice, synovec, dítě sestry
        line({ id: 44, age: 35, sex: 'male', father: 7 }),
        kin({ id: 45, age: 33, sex: 'female', father: 8 }),
        line({ id: 46, age: 5, sex: 'male', father: 12 }),
        kin({ id: 47, age: 12, sex: 'female', father: 50, mother: 13 }),
        // vesničan a povýšený (NPC rod) – do stromu nepatří
        kin({ id: 50, age: 50, sex: 'male', father: 1 }),
        { ...line({ id: 60, age: 28, sex: 'male', father: 2 }), noble: { houseId: 'npc' } },
      ],
      ancestors: [
        { id: 1 },
        { id: 2 },
        { id: 3 },
        { id: 5, fatherId: 2 },
        { id: 7, fatherId: 2 },
        { id: 8, fatherId: 2 },
      ],
      dynasty: {
        lordId: 10,
        lords: [
          { id: 2, name: 'Děd', fromDay: 0, toDay: DAY - 9000 },
          { id: 10, fromDay: DAY - 9000 },
        ],
        // strýc 9 zemřel bezdětný – do stromu nepatří
        deceased: [
          { id: 7, name: 'Strýc', fatherId: 2 },
          { id: 9, name: 'Bezdětný', fatherId: 2 },
        ],
      },
    },
  };
}

describe('familyTreeOf – strom rodu po otcích (změna rozsahu, Martin 12. 12. 2026)', () => {
  it('všichni žijící členové pod svým otcem, zemřelí jen jako spojky, manželky u mužů', () => {
    expect(shape(familyTreeOf([clan()], NO_LINKS))).toEqual([
      '†Děd',
      '  †?',
      '    V:13',
      '    V:10 +V:20 +V:21',
      '      V:30 +V:35',
      '        V:40',
      '      V:31',
      '    V:12',
      '      V:46',
      '  †Strýc',
      '    V:44',
      '  †?',
      '    V:45',
      '  V:14',
    ]);
  });

  it('otec uzlu ukazuje na řádek otce (fatherIndex), kořen null', () => {
    const nodes = familyTreeOf([clan()], NO_LINKS);
    expect(nodes[0]!.fatherIndex).toBeNull();
    const head = nodes.findIndex((n) => n.living?.person.id === 10);
    const son = nodes.find((n) => n.living?.person.id === 30)!;
    expect(son.fatherIndex).toBe(head);
    expect(nodes[nodes[head]!.fatherIndex!]!.living).toBeNull();
  });

  it('napříč vsemi: ves syna, dosazený bratr je jeden uzel, cizí ves se stejnými čísly zvlášť', () => {
    const v: FamilyVillage = {
      villageId: 'V',
      state: {
        people: [
          line({ id: 10, age: 40, sex: 'male', father: 5 }),
          // dcera bratra, který odešel za vojvodu do Y
          kin({ id: 70, age: 8, sex: 'female', father: 12 }),
        ],
        ancestors: [{ id: 5 }, { id: 12, fatherId: 5 }],
      },
    };
    const son: FamilyVillage = {
      villageId: 'S',
      state: {
        people: [
          line({ id: 32, age: 20, sex: 'male', father: 10 }),
          // narozený ve vsi syna (id ≥ firstId) – otec 61 je vesničan vsi syna
          kin({ id: 61, age: 25, sex: 'male' }),
          kin({ id: 62, age: 2, sex: 'female', father: 61 }),
          line({ id: 63, age: 1, sex: 'male', father: 32 }),
        ],
      },
    };
    const y: FamilyVillage = {
      villageId: 'Y',
      state: {
        people: [line({ id: 500, age: 30, sex: 'male' })],
        lineMoves: [
          { fromVillageId: 'V', fromPersonId: 12, personId: 500, day: DAY - 50, fatherId: 5 },
        ],
      },
    };
    const stranger: FamilyVillage = {
      villageId: 'X',
      state: {
        people: [
          line({ id: 12, age: 30, sex: 'male', father: 5 }),
          kin({ id: 30, age: 10, sex: 'female', father: 10 }),
        ],
      },
    };
    const links: FamilyLinks = new Map([['S', { villageId: 'V', firstId: 60 }]]);
    expect(shape(familyTreeOf([v, son, y, stranger], links))).toEqual([
      '†?',
      '  V:10',
      '    S:32',
      '      S:63',
      '  Y:500',
      '    V:70',
      '†?',
      '  X:12',
    ]);
  });

  it('hlavy z historie nesou vládu – i bezdětná, jméno spojky z historie; neznámá osoba ne', () => {
    const heads = [
      { lord: ref('V', 2), name: 'Děd' },
      { lord: ref('V', 9), name: null },
      { lord: ref('V', 8), name: 'Spytihněv' },
      { lord: ref('V', 10), name: null },
      { lord: ref('Z', 4), name: 'Cizí' },
    ];
    const nodes = familyTreeOf([clan()], NO_LINKS, heads);
    expect(shape(nodes).map((row, i) => row + reignMark(nodes[i]))).toEqual([
      '†Děd ⟨0⟩',
      '  †?',
      '    V:13',
      '    V:10 +V:20 +V:21 ⟨3⟩',
      '      V:30 +V:35',
      '        V:40',
      '      V:31',
      '    V:12',
      '      V:46',
      '  †Strýc',
      '    V:44',
      '  †Spytihněv ⟨2⟩',
      '    V:45',
      '  †Bezdětný ⟨1⟩',
      '  V:14',
    ]);
  });

  it('hlava, která se přestěhovala jinam (dosazený muž), nese vládu ve vsi, kde žije', () => {
    const v: FamilyVillage = {
      villageId: 'V',
      state: { people: [line({ id: 10, age: 40, sex: 'male' })] },
    };
    const y: FamilyVillage = {
      villageId: 'Y',
      state: {
        people: [line({ id: 500, age: 30, sex: 'male' })],
        lineMoves: [
          { fromVillageId: 'V', fromPersonId: 12, personId: 500, day: DAY - 50, fatherId: 10 },
        ],
      },
    };
    const nodes = familyTreeOf([v, y], NO_LINKS, [{ lord: ref('V', 12), name: null }]);
    expect(nodes.map((n) => [n.living?.villageId, n.living?.person.id, n.reign])).toEqual([
      ['V', 10, null],
      ['Y', 500, 0],
    ]);
  });

  it('bez mužů rodu prázdný strom', () => {
    const village: FamilyVillage = {
      villageId: 'V',
      state: { people: [kin({ id: 1, age: 30, sex: 'male' })] },
    };
    expect(familyTreeOf([village], NO_LINKS)).toEqual([]);
  });
});

/** Ves s vojvody a dnem založení. */
function lordsVillage(
  villageId: string,
  foundedDay: number,
  lords: LordRecord[],
  foundedFrom?: FoundedFrom,
): FamilyHeadVillage {
  return {
    villageId,
    state: {
      foundedDay,
      dynasty: { lordId: null, lords },
      ...(foundedFrom ? { foundedFrom } : {}),
    },
  };
}

describe('lordHistoryFromStates – historie hlav rodu ze vsí', () => {
  it('jedna ves: zemřelí vojvodové a otevřený řádek dnešní hlavy bez jména, každý s osobou', () => {
    const v = lordsVillage('V', 100, [
      { id: 1, name: 'Zakladatel', fromDay: 100, toDay: 900 },
      { id: 5, name: 'Bořivoj', fromDay: 900, toDay: 1800 },
      { id: 9, name: 'Vratislav', fromDay: 1800 },
    ]);
    expect(
      lordHistoryFromStates({ headVillage: v, motherVillage: null, head: 9, successionDay: null }),
    ).toEqual([
      { fromDay: 100, toDay: 900, name: 'Zakladatel', lord: ref('V', 1) },
      { fromDay: 900, toDay: 1800, name: 'Bořivoj', lord: ref('V', 5) },
      { fromDay: 1800, toDay: null, name: null, lord: ref('V', 9) },
    ]);
  });

  it('ves syna: vojvodové matky do založení, pak vlastní', () => {
    const mother = lordsVillage('M', 100, [
      { id: 1, name: 'Zakladatel', fromDay: 100, toDay: 900 },
      // vládl matce i po založení vsi syna – do kmene vsi syna nepatří
      { id: 5, name: 'Bořivoj', fromDay: 900, toDay: 1800 },
      { id: 7, fromDay: 1800 },
    ]);
    const v = lordsVillage('V', 1200, [
      { id: 30, name: 'Spytihněv', fromDay: 1200, toDay: 2000 },
      { id: 60, fromDay: 2000 },
    ]);
    expect(
      lordHistoryFromStates({
        headVillage: v,
        motherVillage: mother,
        head: 60,
        successionDay: 2000,
      }),
    ).toEqual([
      { fromDay: 100, toDay: 900, name: 'Zakladatel', lord: ref('M', 1) },
      { fromDay: 1200, toDay: 2000, name: 'Spytihněv', lord: ref('V', 30) },
      { fromDay: 2000, toDay: null, name: null, lord: ref('V', 60) },
    ]);
  });

  it('mladší syn po losu (vojvodou je bratr): otevřený řádek od dne nástupnictví', () => {
    const v = lordsVillage('V', 100, [
      { id: 1, fromDay: 100, toDay: 900 },
      { id: 11, name: 'Bratr', fromDay: 900 },
    ]);
    expect(
      lordHistoryFromStates({ headVillage: v, motherVillage: null, head: 12, successionDay: 900 }),
    ).toEqual([
      { fromDay: 100, toDay: 900, name: null, lord: ref('V', 1) },
      { fromDay: 900, toDay: null, name: null, lord: ref('V', 12) },
    ]);
    // bez dne nástupnictví i bez vlastního záznamu – od založení vsi
    expect(
      lordHistoryFromStates({ headVillage: v, motherVillage: null, head: 12, successionDay: null }),
    ).toEqual([{ fromDay: 100, toDay: null, name: null, lord: ref('V', 12) }]);
  });

  it('hlava právě zemřela (nástupnictví čeká): její vláda zůstane otevřená od jejího záznamu', () => {
    const v = lordsVillage('V', 100, [
      { id: 1, name: 'Zakladatel', fromDay: 100, toDay: 900 },
      { id: 5, name: 'Bořivoj', fromDay: 900, toDay: 1800 },
      // ves si už dosadila vlastního vojvodu – hráčovo nástupnictví ještě neproběhlo
      { id: 9, fromDay: 1800 },
    ]);
    expect(
      lordHistoryFromStates({ headVillage: v, motherVillage: null, head: 5, successionDay: null }),
    ).toEqual([
      { fromDay: 100, toDay: 900, name: 'Zakladatel', lord: ref('V', 1) },
      { fromDay: 900, toDay: null, name: null, lord: ref('V', 5) },
    ]);
  });

  it('hlava, která se jen přestěhovala (vojvoda odešel s osadníky), vládne dál jedním řádkem', () => {
    const mother = lordsVillage('M', 100, [
      { id: 1, name: 'Zakladatel', fromDay: 100, toDay: 900 },
      // Bořivoj odešel s osadníky zakládat V – záznam matky uzavřel odchod
      { id: 5, name: 'Bořivoj', fromDay: 900, toDay: 1200 },
    ]);
    const v = lordsVillage(
      'V',
      1200,
      [
        { id: 5, name: 'Bořivoj', fromDay: 1200, toDay: 1800 },
        { id: 41, fromDay: 1800 },
      ],
      { villageId: 'M', firstId: 40 },
    );
    expect(
      lordHistoryFromStates({
        headVillage: v,
        motherVillage: mother,
        head: 41,
        successionDay: 1800,
      }),
    ).toEqual([
      { fromDay: 100, toDay: 900, name: 'Zakladatel', lord: ref('M', 1) },
      { fromDay: 900, toDay: 1800, name: 'Bořivoj', lord: ref('M', 5) },
      { fromDay: 1800, toDay: null, name: null, lord: ref('V', 41) },
    ]);
    // zakladatel rodu sám odešel s celou vsí – v kmeni jednou, od začátku vlády v matce
    const founder = lordsVillage('V', 1200, [{ id: 1, fromDay: 1200 }], {
      villageId: 'M',
      firstId: 40,
    });
    expect(
      lordHistoryFromStates({
        headVillage: founder,
        motherVillage: lordsVillage('M', 100, [{ id: 1, fromDay: 100, toDay: 1200 }]),
        head: 1,
        successionDay: null,
      }),
    ).toEqual([{ fromDay: 100, toDay: null, name: null, lord: ref('M', 1) }]);
    // bez foundedFrom (ves syna ze schránky správce) se záznamy neslučují
    expect(
      lordHistoryFromStates({
        headVillage: lordsVillage('V', 1200, [{ id: 1, fromDay: 1200 }]),
        motherVillage: lordsVillage('M', 100, [{ id: 1, fromDay: 100, toDay: 1200 }]),
        head: 1,
        successionDay: null,
      }),
    ).toEqual([
      { fromDay: 100, toDay: 1200, name: null, lord: ref('M', 1) },
      { fromDay: 1200, toDay: null, name: null, lord: ref('V', 1) },
    ]);
  });

  it('vláda 0 dní zůstane; stejná osoba se stejným dnem začátku se nezdvojí', () => {
    const v = lordsVillage('V', 100, [
      { id: 1, name: 'Zakladatel', fromDay: 100, toDay: 100 },
      { id: 9, fromDay: 100 },
    ]);
    const rows = lordHistoryFromStates({
      headVillage: v,
      motherVillage: lordsVillage('M', 0, [{ id: 3, fromDay: 100, toDay: 100 }]),
      head: 9,
      successionDay: null,
    });
    expect(rows).toEqual([
      { fromDay: 100, toDay: 100, name: null, lord: ref('M', 3) },
      { fromDay: 100, toDay: 100, name: 'Zakladatel', lord: ref('V', 1) },
      { fromDay: 100, toDay: null, name: null, lord: ref('V', 9) },
    ]);
    // hlava zemřela v den nástupu, nástupnictví ještě neproběhlo – jediný (otevřený) řádek
    expect(
      lordHistoryFromStates({
        headVillage: lordsVillage('V', 100, [{ id: 9, fromDay: 100, toDay: 100 }]),
        motherVillage: null,
        head: 9,
        successionDay: null,
      }),
    ).toEqual([{ fromDay: 100, toDay: null, name: null, lord: ref('V', 9) }]);
  });
});
