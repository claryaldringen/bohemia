import { describe, expect, it } from 'vitest';
import type { FamilyMember, FamilyTreeData } from '@bohemia/game';
import { familyView, reignYears } from '../family-view';

// Pohled na rodokmen (family-tree.md – Rod – rodokmen, plán 2026-12-12-family-tree – Rozhodnutí
// plánu 16): roky vlády jako čísla, popisky hlav a ostatních jen jménem (bez vsi a bez vztahu
// k hlavě), portrét podle věku a pohlaví a čáry stromu po patrech.

const member = (over: Partial<FamilyMember>): FamilyMember => ({
  depth: 0,
  fatherIndex: null,
  living: null,
  name: null,
  reign: null,
  senior: false,
  wives: [],
  ...over,
});

// Děd (531–558) ├ Otec (558–590) │ ├ Vratislav (dnes) │ └ Dcera ├ spojka bez jména │ └ Bratranec
const DATA: FamilyTreeData = {
  unknownHeads: [
    { name: 'Krok', reign: { fromYear: 500, toYear: 531 } },
    { name: null, reign: { fromYear: 531, toYear: 531 } },
  ],
  tree: [
    member({ name: 'Bořivoj', reign: { fromYear: 531, toYear: 558 } }),
    member({ depth: 1, fatherIndex: 0, reign: { fromYear: 558, toYear: 590 } }),
    member({
      depth: 2,
      fatherIndex: 1,
      living: { name: 'Vratislav', sex: 'male', age: 41 },
      reign: { fromYear: 590, toYear: null },
      wives: [
        { name: 'Drahomíra', sex: 'female', age: 38 },
        { name: null, sex: null, age: 25 },
      ],
    }),
    member({
      depth: 2,
      fatherIndex: 1,
      living: { name: 'Ludmila', sex: 'female', age: 12 },
    }),
    member({ depth: 1, fatherIndex: 0, name: null }),
    member({
      depth: 2,
      fatherIndex: 4,
      living: { name: null, sex: null, age: 70 },
      senior: true,
    }),
  ],
};

describe('reignYears', () => {
  it('roky vlády jako čísla; dnešní hlava jen od', () => {
    expect(reignYears({ fromYear: 531, toYear: 558 })).toBe('531–558');
    expect(reignYears({ fromYear: 558, toYear: null })).toBe('558–');
  });
});

describe('familyView', () => {
  const view = familyView(DATA);

  it('hlavy s roky a popiskem; se jménem, bez jména i dnešní', () => {
    const [ded, otec, vratislav] = view.rows;
    expect(ded).toMatchObject({
      kind: 'head',
      reign: '531–558',
      label: 'Bořivoj, vládl 531–558',
      lord: false,
    });
    expect(otec).toMatchObject({ kind: 'head', reign: '558–590', label: 'Vládl 558–590' });
    expect(vratislav).toMatchObject({
      kind: 'living',
      reign: '590–',
      label: 'Vratislav, vládne od 590',
      lord: true,
      person: { icon: 'man', age: 41 },
    });
  });

  it('ostatní jen jménem – bez vsi a bez vztahu k hlavě; bez jména bez popisku', () => {
    const ludmila = view.rows[3];
    expect(ludmila).toMatchObject({ kind: 'living', reign: null, label: 'Ludmila', lord: false });
    expect(view.rows[4]).toMatchObject({ kind: 'connector', label: null, person: null });
    expect(view.rows[5]).toMatchObject({ kind: 'living', label: null, senior: true });
  });

  it('portrét podle věku a pohlaví; manželky vedle muže, hlavní první', () => {
    expect(view.rows[3]?.person?.icon).toBe('child');
    expect(view.rows[5]?.person).toEqual({ icon: 'elder', age: 70 });
    expect(view.rows[2]?.wives).toEqual([
      { icon: 'woman', age: 38, label: 'Drahomíra' },
      { icon: 'woman', age: 25, label: null },
    ]);
  });

  it('hlava bez jména, kterou strom nezná, má roky a popisek', () => {
    expect(view.unknownHeads).toEqual([
      { reign: '500–531', label: 'Krok, vládl 500–531' },
      { reign: '531–531', label: 'Vládl 531–531' },
    ]);
  });

  it('čáry stromu po patrech: odbočka, poslední dítě a svislice předka', () => {
    expect(view.rows.map((r) => r.depth)).toEqual([0, 1, 2, 2, 1, 2]);
    expect(view.rows.map((r) => r.guides)).toEqual([
      [],
      ['tee'],
      ['pipe', 'tee'],
      ['pipe', 'last'],
      ['last'],
      ['blank', 'last'],
    ]);
  });

  it('prázdný rodokmen – žádné řádky', () => {
    expect(familyView({ unknownHeads: [], tree: [] })).toEqual({ unknownHeads: [], rows: [] });
  });
});
