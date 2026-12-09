import type { VillageRoadEnd } from '../../road-end-view';
import { describe, expect, it } from 'vitest';
import type { SceneVillage } from '../../village-view';
import type { VillageTarget } from '../village-picking';
import {
  describeTarget,
  allDwellingsTarget,
  dwellingsTarget,
  followConstruction,
  herdInput,
  nextSelection,
  peopleTarget,
  selectedCaptives,
  selectedHerd,
  selectedVillageAnimals,
  selectedPeopleCarts,
  selectedPeopleIds,
  selectedPeopleVillage,
  presentTarget,
  selectedDwellingIds,
  selectsAllDwellings,
} from '../village-selection';

// Výběr víc obydlí (migration.md): Ctrl / Shift + klik přidá nebo ubere, Ctrl + A všechna.

const dwelling = (id: number, built = true): SceneVillage['dwellings'][number] => ({
  id,
  type: 'zemnice',
  position: { x: id * 10, z: 0, rotation: 0 },
  built,
  progress: built ? 1 : 0.2,
});
const village: SceneVillage = {
  dwellings: [dwelling(1), dwelling(2), dwelling(3), dwelling(40, false)],
  fields: [
    { id: 5, parts: [{ id: 51, cell: { x: 2, y: 0 }, x: 37.5, z: 7.5, size: 15, stage: 'sown' }] },
  ],
  orchards: [
    {
      id: 6,
      squares: [
        {
          cell: { x: 4, y: 4 },
          x: 67.5,
          z: 67.5,
          size: 15,
          planting: 1,
          growth: 1,
          fruit: false,
        },
      ],
    },
  ],
};
const part = { kind: 'field-part', id: 5, cell: { x: 2, y: 0 } } as const;
const square = { kind: 'orchard-square', id: 6, cell: { x: 4, y: 4 } } as const;

describe('výběr všech polí (Martin 24. 10. 2026)', () => {
  const many: SceneVillage = {
    ...village,
    fields: [
      { id: 5, parts: [] },
      { id: 7, parts: [] },
    ],
  };

  it('zaniklá pole z výběru vypadnou, jedno zbylé je pole, žádné nic', () => {
    const all: VillageTarget = { kind: 'fields', ids: [5, 7] };
    expect(presentTarget(many, all)).toBe(all);
    expect(presentTarget(many, { kind: 'fields', ids: [5, 9] })).toEqual({ kind: 'field', id: 5 });
    expect(presentTarget(many, { kind: 'fields', ids: [8, 9] })).toBeNull();
  });

  it('jiný klik výběr všech polí nahradí, s Ctrl na prázdno ho nechá', () => {
    const all: VillageTarget = { kind: 'fields', ids: [5, 7] };
    expect(nextSelection(all, { kind: 'dwelling', id: 1 }, false)).toEqual({
      kind: 'dwelling',
      id: 1,
    });
    expect(nextSelection(all, null, true)).toBe(all);
  });
});

describe('nextSelection', () => {
  it('bez modifikátoru vybere, co je pod kurzorem; prázdná zem výběr zruší', () => {
    expect(nextSelection(null, { kind: 'dwelling', id: 1 }, false)).toEqual({
      kind: 'dwelling',
      id: 1,
    });
    expect(nextSelection({ kind: 'dwellings', ids: [1, 2] }, null, false)).toBeNull();
    expect(nextSelection({ kind: 'dwelling', id: 1 }, { kind: 'field', id: 5 }, false)).toEqual({
      kind: 'field',
      id: 5,
    });
  });

  it('s Ctrl / Shift přidá obydlí k výběru a znovu ho ubere', () => {
    const one = nextSelection(null, { kind: 'dwelling', id: 1 }, true);
    expect(one).toEqual({ kind: 'dwelling', id: 1 });
    const two = nextSelection(one, { kind: 'dwelling', id: 3 }, true);
    expect(two).toEqual({ kind: 'dwellings', ids: [1, 3] });
    const three = nextSelection(two, { kind: 'dwelling', id: 2 }, true);
    expect(three).toEqual({ kind: 'dwellings', ids: [1, 3, 2] });
    expect(nextSelection(three, { kind: 'dwelling', id: 3 }, true)).toEqual({
      kind: 'dwellings',
      ids: [1, 2],
    });
    // ubrání z dvou nechá jedno obydlí, z jednoho nic
    expect(nextSelection(two, { kind: 'dwelling', id: 1 }, true)).toEqual({
      kind: 'dwelling',
      id: 3,
    });
    expect(nextSelection(one, { kind: 'dwelling', id: 1 }, true)).toBeNull();
  });

  it('s modifikátorem prázdná zem ani cesta či pole vybraná obydlí nezruší', () => {
    const two = { kind: 'dwellings', ids: [1, 2] } as const;
    expect(nextSelection(two, null, true)).toBe(two);
    expect(nextSelection(two, { kind: 'road', id: 7 }, true)).toBe(two);
    expect(nextSelection(two, { kind: 'cemetery', id: 7 }, true)).toBe(two);
    const one = { kind: 'dwelling', id: 1 } as const;
    expect(nextSelection(one, { kind: 'road', id: 7 }, true)).toBe(one);
    // bez vybraných obydlí se cesta vybere sama, bez modifikátoru vždy
    expect(nextSelection(null, { kind: 'road', id: 7 }, true)).toEqual({ kind: 'road', id: 7 });
    expect(nextSelection(two, { kind: 'road', id: 7 }, false)).toEqual({ kind: 'road', id: 7 });
    // k poli se obydlí přidat nedá – vybere se obydlí samo
    expect(nextSelection({ kind: 'field', id: 5 }, { kind: 'dwelling', id: 2 }, true)).toEqual({
      kind: 'dwelling',
      id: 2,
    });
  });
});

describe('klik vybere díl, dvojklik celé pole či sad (fields.md – Co hráč vidí)', () => {
  it('klik na pole vybere díl, dvojklik celé pole; sad stejně po čtvercích', () => {
    expect(nextSelection(null, part, false)).toBe(part);
    expect(nextSelection(part, part, false, true)).toEqual({ kind: 'field', id: 5 });
    expect(nextSelection(null, square, false)).toBe(square);
    expect(nextSelection(square, square, false, true)).toEqual({ kind: 'orchard', id: 6 });
  });

  it('dvojklik na obydlí, hřbitov či prázdnou zem je jako klik', () => {
    expect(nextSelection(null, { kind: 'dwelling', id: 1 }, false, true)).toEqual({
      kind: 'dwelling',
      id: 1,
    });
    expect(nextSelection(null, { kind: 'cemetery', id: 3 }, false, true)).toEqual({
      kind: 'cemetery',
      id: 3,
    });
    expect(nextSelection(part, null, false, true)).toBeNull();
  });

  it('s Ctrl / Shift díl ani celé pole vybraná obydlí nezruší', () => {
    const two = { kind: 'dwellings', ids: [1, 2] } as const;
    expect(nextSelection(two, part, true)).toBe(two);
    expect(nextSelection(two, part, true, true)).toBe(two);
    expect(nextSelection(null, part, true, true)).toEqual({ kind: 'field', id: 5 });
  });
});

describe('allDwellingsTarget a presentTarget', () => {
  it('Ctrl + A vybere všechna hotová obydlí – staveniště ne', () => {
    expect(allDwellingsTarget(village)).toEqual({ kind: 'dwellings', ids: [1, 2, 3] });
    expect(allDwellingsTarget({ dwellings: [dwelling(1)], fields: [] })).toEqual({
      kind: 'dwelling',
      id: 1,
    });
    expect(allDwellingsTarget({ dwellings: [dwelling(9, false)], fields: [] })).toBeNull();
  });

  it('zaniklá obydlí z výběru vypadnou, beze změny zůstane tentýž objekt', () => {
    const target = { kind: 'dwellings', ids: [1, 2] } as const;
    expect(presentTarget(village, target)).toBe(target);
    expect(presentTarget(village, { kind: 'dwellings', ids: [1, 99] })).toEqual({
      kind: 'dwelling',
      id: 1,
    });
    expect(presentTarget(village, { kind: 'dwellings', ids: [98, 99] })).toBeNull();
    expect(presentTarget(village, { kind: 'dwelling', id: 99 })).toBeNull();
    expect(presentTarget(village, null)).toBeNull();
    const field = { kind: 'field', id: 5 } as const;
    expect(presentTarget(village, field)).toBe(field);
  });

  it('díl pole a čtverec sadu, které zanikly (les, stavba), z výběru vypadnou', () => {
    expect(presentTarget(village, part)).toBe(part);
    expect(presentTarget(village, square)).toBe(square);
    expect(presentTarget(village, { ...part, cell: { x: 3, y: 0 } })).toBeNull();
    expect(presentTarget(village, { ...square, id: 7 })).toBeNull();
  });

  it('id vybraných obydlí a výběr z id', () => {
    expect(selectedDwellingIds({ kind: 'dwelling', id: 4 })).toEqual([4]);
    expect(selectedDwellingIds({ kind: 'dwellings', ids: [4, 5] })).toEqual([4, 5]);
    expect(selectedDwellingIds({ kind: 'field', id: 4 })).toEqual([]);
    expect(selectedDwellingIds(null)).toEqual([]);
    expect(dwellingsTarget([])).toBeNull();
  });
});

describe('selectsAllDwellings', () => {
  const key = (
    code: string,
    mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {},
  ) => ({
    code,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  });

  it('Ctrl + A a Cmd + A, samotné A (posun kamery) ani s Alt / Shift ne', () => {
    expect(selectsAllDwellings(key('KeyA', { ctrlKey: true }))).toBe(true);
    expect(selectsAllDwellings(key('KeyA', { metaKey: true }))).toBe(true);
    expect(selectsAllDwellings(key('KeyA'))).toBe(false);
    expect(selectsAllDwellings(key('KeyA', { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(selectsAllDwellings(key('KeyA', { ctrlKey: true, altKey: true }))).toBe(false);
    expect(selectsAllDwellings(key('KeyZ', { ctrlKey: true }))).toBe(false);
  });
});

describe('výpis výběru do konzole (Martin 24. 10. 2026)', () => {
  const roads = [
    {
      id: 9,
      points: [
        { x: 0, z: 0 },
        { x: 50, z: 0 },
      ],
      grade: 'trodden' as const,
    },
    {
      id: 2,
      points: [
        { x: 50, z: 0 },
        { x: 100, z: 0 },
      ],
      grade: 'improved' as const,
    },
  ];
  it('cesta – úseky řetězu a úsek pod kurzorem', () => {
    const text = describeTarget({ kind: 'road', id: 2, segment: 9 }, { roads });
    expect(text).toMatch(/^road 2 – úseky /);
    expect(text).toContain('9');
    expect(text).toContain('kliknutý úsek 9');
  });
  it('cesta – oba konce z pohledu na ves (Martin 25. 10. 2026)', () => {
    const end = (log: string): VillageRoadEnd => ({
      kind: 'place',
      name: '',
      icon: null,
      arrow: null,
      target: null,
      log,
    });
    const text = describeTarget({ kind: 'road', id: 2, segment: 2 }, { roads }, [
      { segments: [2], ends: [end('dwelling 12'), end('junction 565')] },
    ]);
    expect(text).toMatch(/ – od dwelling 12 do junction 565$/);
  });
  it('ostatní – typ a id', () => {
    expect(describeTarget({ kind: 'dwelling', id: 5 }, { roads })).toBe('dwelling {"id":5}');
    expect(describeTarget({ kind: 'cart', id: 3 }, { roads })).toBe('cart {"id":3}');
  });
});

describe('výběr bourané stavby', () => {
  const site = { ...dwelling(90, false), progress: 0.75, demolition: 0.25 };
  const demolishing: SceneVillage = {
    ...village,
    dwellings: [dwelling(2), site],
    demolitions: [{ id: 90, structure: 'dwelling', targetId: 1 }],
  };

  it('vybrané obydlí zůstane vybrané jako staveniště bourání', () => {
    expect(presentTarget(demolishing, { kind: 'dwelling', id: 1 })).toEqual({
      kind: 'dwelling',
      id: 90,
    });
    // už převedený výběr i obydlí, které se nebourá, zůstanou, jak jsou
    const moved: VillageTarget = { kind: 'dwelling', id: 90 };
    expect(presentTarget(demolishing, moved)).toBe(moved);
    const other: VillageTarget = { kind: 'dwelling', id: 2 };
    expect(presentTarget(demolishing, other)).toBe(other);
  });

  it('humno a svatyně se bourají stejně, zaniklé obydlí bez bourání výběr zruší', () => {
    const more: SceneVillage = {
      ...demolishing,
      demolitions: [
        { id: 91, structure: 'threshing-floor', targetId: 7 },
        { id: 92, structure: 'shrine', targetId: 8 },
      ],
    };
    expect(presentTarget(more, { kind: 'threshing-floor', id: 7 })).toEqual({
      kind: 'threshing-floor',
      id: 91,
    });
    expect(presentTarget(more, { kind: 'sacred', id: 8 })).toEqual({ kind: 'sacred', id: 92 });
    expect(presentTarget(more, { kind: 'dwelling', id: 1 })).toBeNull();
  });
});

describe('výběr staveniště po dostavění (jako v 0 A.D. – web-ui.md, Výběr)', () => {
  // staveniště 40 (id stavby) se dostavělo na obydlí 7 (id obydlí) na stejném místě
  const site = dwelling(40, false);
  const done: SceneVillage = {
    ...village,
    dwellings: [dwelling(1), dwelling(2), dwelling(3), { ...dwelling(7), position: site.position }],
  };

  it('vybrané staveniště přejde na hotové obydlí na jeho místě', () => {
    expect(followConstruction(village, done, { kind: 'dwelling', id: 40 })).toEqual({
      kind: 'dwelling',
      id: 7,
    });
    // bez přechodu by výběr zmizel
    expect(presentTarget(done, { kind: 'dwelling', id: 40 })).toBeNull();
  });

  it('dílna: přejde jen na hotovou dílnu stejného řemesla; ve výběru víc obydlí také', () => {
    const smithy = { ...site, craft: 'smith' as const };
    const before: SceneVillage = { ...village, dwellings: [dwelling(1), smithy] };
    const built = (craft?: 'smith' | 'potter'): SceneVillage => ({
      ...village,
      dwellings: [
        dwelling(1),
        { ...dwelling(7), position: site.position, ...(craft && { craft }) },
      ],
    });
    expect(followConstruction(before, built('smith'), { kind: 'dwelling', id: 40 })).toEqual({
      kind: 'dwelling',
      id: 7,
    });
    expect(followConstruction(before, built('potter'), { kind: 'dwelling', id: 40 })).toBeNull();
    expect(followConstruction(before, built(), { kind: 'dwelling', id: 40 })).toBeNull();
    expect(followConstruction(before, built('smith'), { kind: 'dwellings', ids: [1, 40] })).toEqual(
      { kind: 'dwellings', ids: [1, 7] },
    );
  });

  it('staveniště trvá, jiná poloha, jiný typ nebo bourání – výběr se nemění (null)', () => {
    const target: VillageTarget = { kind: 'dwelling', id: 40 };
    expect(followConstruction(village, village, target)).toBeNull();
    const elsewhere: SceneVillage = { ...village, dwellings: [dwelling(1), dwelling(7)] };
    expect(followConstruction(village, elsewhere, target)).toBeNull();
    const other: SceneVillage = {
      ...village,
      dwellings: [{ ...dwelling(7), type: 'polozemnice', position: site.position }],
    };
    expect(followConstruction(village, other, target)).toBeNull();
    // dobourané obydlí (staveniště bourání zmizí) se za nic nevymění
    const razing: SceneVillage = { ...village, dwellings: [{ ...site, demolition: 0.5 }] };
    expect(followConstruction(razing, done, target)).toBeNull();
    // hotové obydlí a jiné cíle beze změny
    expect(followConstruction(village, done, { kind: 'dwelling', id: 1 })).toBeNull();
    expect(followConstruction(village, done, { kind: 'field', id: 5 })).toBeNull();
  });
});

describe('výběr lidí (expeditions.md – Výběr a skupina)', () => {
  const person = (id: number): VillageTarget => ({ kind: 'person', id });
  // skupina [3, 4] je ve výpravě vsi scény; ve vsi v2 má osoba 3 skupinu [3, 9]
  const party = (id: number, village: string | undefined): readonly number[] | null => {
    if (village === 'v2') return id === 3 ? [3, 9] : null;
    return [3, 4].includes(id) ? [3, 4] : null;
  };

  it('peopleTarget a selectedPeopleIds', () => {
    expect(peopleTarget([])).toBeNull();
    expect(peopleTarget([5])).toEqual(person(5));
    expect(peopleTarget([5, 6])).toEqual({ kind: 'people', ids: [5, 6] });
    expect(selectedPeopleIds({ kind: 'people', ids: [5, 6] })).toEqual([5, 6]);
    expect(selectedPeopleIds(person(5))).toEqual([5]);
    expect(selectedPeopleIds({ kind: 'dwelling', id: 1 })).toEqual([]);
  });

  it('Shift + klik na dva lidi vybere oba, znovu na prvního ho ubere', () => {
    const one = nextSelection(person(1), person(2), true, false, party);
    expect(one).toEqual({ kind: 'people', ids: [1, 2] });
    expect(nextSelection(one, person(1), true, false, party)).toEqual(person(2));
  });

  it('klik na člena skupiny vybere celou skupinu', () => {
    expect(nextSelection(null, person(3), false, false, party)).toEqual({
      kind: 'people',
      ids: [3, 4],
    });
  });

  it('Shift + klik na člena skupiny přidá, nebo ubere celou skupinu', () => {
    const added = nextSelection(person(1), person(4), true, false, party);
    expect(added).toEqual({ kind: 'people', ids: [1, 3, 4] });
    expect(nextSelection(added, person(3), true, false, party)).toEqual(person(1));
  });

  it('člověk jiné domovské vsi výběr nahradí – výběr nese jeho ves', () => {
    const far = { kind: 'person', id: 3, villageId: 'v2' } as const;
    // stejné id 3 jako člen skupiny vsi scény – vybere se skupina vsi v2, ne [3, 4]
    const picked = nextSelection(person(1), far, true, false, party);
    expect(picked).toEqual({ kind: 'people', ids: [3, 9], villageId: 'v2' });
    expect(selectedPeopleVillage(picked)).toBe('v2');
    // zpět člověk vsi scény (bez villageId) – zase nahradí
    expect(nextSelection(picked, person(3), true, false, party)).toEqual({
      kind: 'people',
      ids: [3, 4],
    });
    // Shift + klik v téže vsi přidává
    expect(
      nextSelection({ kind: 'person', id: 5, villageId: 'v2' }, far, true, false, party),
    ).toEqual({ kind: 'people', ids: [5, 3, 9], villageId: 'v2' });
  });

  it('člověk k obydlím výběr nahradí a obydlí k lidem ne', () => {
    const dwellings = { kind: 'dwellings', ids: [1, 2] } as const;
    expect(nextSelection(dwellings, person(1), true, false, party)).toEqual(person(1));
    expect(
      nextSelection({ kind: 'people', ids: [1, 2] }, { kind: 'dwelling', id: 7 }, true),
    ).toEqual({ kind: 'people', ids: [1, 2] });
  });

  it('prázdná zem s Shiftem výběr lidí nechá, bez Shiftu zruší', () => {
    const people = { kind: 'people', ids: [1, 2] } as const;
    expect(nextSelection(people, null, true)).toEqual(people);
    expect(nextSelection(people, null, false)).toBeNull();
  });
});

describe('vůz ve výběru lidí (groups.md – Rozhodnutí plánu 16, Vozy s jídlem)', () => {
  const person = (id: number): VillageTarget => ({ kind: 'person', id });
  const cart = (id: number): VillageTarget => ({ kind: 'cart', id });
  const cartAt = (id: number): NonNullable<SceneVillage['carts']>[number] => ({
    id,
    kind: 'two-wheel',
    x: 0,
    z: 0,
    condition: 1,
    job: null,
  });

  it('Shift + klik na vůz přidá vůz k vybraným lidem vsi, znovu ho ubere', () => {
    const one = nextSelection(person(1), cart(7), true);
    expect(one).toEqual({ kind: 'people', ids: [1], carts: [7] });
    expect(selectedPeopleIds(one)).toEqual([1]);
    expect(selectedPeopleCarts(one)).toEqual([7]);
    const two = nextSelection(one, cart(8), true);
    expect(selectedPeopleCarts(two)).toEqual([7, 8]);
    expect(nextSelection(two, cart(7), true)).toEqual({ kind: 'people', ids: [1], carts: [8] });
    expect(nextSelection(one, cart(7), true)).toEqual(person(1));
  });

  it('Shift + klik na člověka k vybranému vozu; lidé přibývají a vozy zůstanou', () => {
    const one = nextSelection(cart(7), person(1), true);
    expect(one).toEqual({ kind: 'people', ids: [1], carts: [7] });
    expect(nextSelection(one, person(2), true)).toEqual({
      kind: 'people',
      ids: [1, 2],
      carts: [7],
    });
    // poslední člověk ubraný – zbude vůz
    expect(nextSelection(one, person(1), true)).toEqual(cart(7));
  });

  it('bez Shiftu vůz i člověk výběr nahradí; člověk jiné vsi vozy nevezme', () => {
    const both: VillageTarget = { kind: 'people', ids: [1], carts: [7] };
    expect(nextSelection(both, cart(8), false)).toEqual(cart(8));
    expect(nextSelection(both, person(2), false)).toEqual(person(2));
    expect(nextSelection(both, { kind: 'person', id: 3, villageId: 'v2' }, true)).toEqual({
      kind: 'person',
      id: 3,
      villageId: 'v2',
    });
    // lidé jiné vsi vůz vsi scény nevezmou
    const other: VillageTarget = { kind: 'person', id: 3, villageId: 'v2' };
    expect(nextSelection(other, cart(7), true)).toEqual(other);
  });

  it('vůz, který ves už doma nemá (odjel s výpravou), z výběru vypadne', () => {
    const scene: SceneVillage = { ...village, carts: [cartAt(7)] };
    const both: VillageTarget = { kind: 'people', ids: [1], carts: [7, 8] };
    expect(presentTarget(scene, both)).toEqual({ kind: 'people', ids: [1], carts: [7] });
    const kept: VillageTarget = { kind: 'people', ids: [1], carts: [7] };
    expect(presentTarget(scene, kept)).toBe(kept);
    expect(presentTarget({ ...village }, kept)).toEqual(person(1));
  });
});

describe('výběr bojovníků v boji skupin (Úloha B6)', () => {
  const partyOf = (): readonly number[] => [1, 2, 3];

  it('klik na bojovníka vybere jen jeho, ne celou skupinu; Shift přidá dalšího', () => {
    const one = nextSelection(null, { kind: 'person', id: 2, alone: true }, false, false, partyOf);
    expect(one).toEqual({ kind: 'person', id: 2 });
    const two = nextSelection(one, { kind: 'person', id: 3, alone: true }, true, false, partyOf);
    expect(two).toEqual({ kind: 'people', ids: [2, 3] });
    // člen skupiny bez boje dál vybere celou skupinu
    expect(nextSelection(null, { kind: 'person', id: 2 }, false, false, partyOf)).toEqual({
      kind: 'people',
      ids: [1, 2, 3],
    });
  });

  it('obdélník tažením přidá bojovníky k lidem téže vsi, jiná ves nebo nic vybraného – nahradí', () => {
    const box: VillageTarget = { kind: 'people', ids: [3, 4] };
    expect(nextSelection({ kind: 'person', id: 1 }, box, true)).toEqual({
      kind: 'people',
      ids: [1, 3, 4],
    });
    expect(nextSelection({ kind: 'person', id: 1, villageId: 'v2' }, box, true)).toBe(box);
    expect(nextSelection({ kind: 'dwelling', id: 5 }, box, true)).toBe(box);
    expect(nextSelection({ kind: 'person', id: 1 }, null, true)).toEqual({ kind: 'person', id: 1 });
  });
});

describe('výběr zajatců (plán 2026-12-08-captives-forest-herds – Úloha 6)', () => {
  const a = { villageId: 'vk', personId: 5 };
  const b = { villageId: 'vk', personId: 6 };
  const c = { villageId: 'vb', personId: 5 };
  const click = (ref: typeof a, journeyId = 'j1'): VillageTarget => ({
    kind: 'captives',
    journeyId,
    refs: [ref],
  });
  // skupina zajatců: a a b spolu, c sám
  const captivesOf = (_j: string, ref: typeof a): readonly (typeof a)[] =>
    ref === c ? [c] : [a, b];

  it('klik vybere zajatce skupiny, Shift přidá jinou skupinu a ubere vybranou; jiná výprava nahradí', () => {
    const group = nextSelection(null, click(a), false, false, undefined, captivesOf);
    expect(group).toEqual({ kind: 'captives', journeyId: 'j1', refs: [a, b] });
    const more = nextSelection(group, click(c), true, false, undefined, captivesOf);
    expect(more).toEqual({ kind: 'captives', journeyId: 'j1', refs: [a, b, c] });
    expect(nextSelection(more, click(b), true, false, undefined, captivesOf)).toEqual({
      kind: 'captives',
      journeyId: 'j1',
      refs: [c],
    });
    expect(nextSelection(more, click(c, 'j2'), true, false, undefined, captivesOf)).toEqual({
      kind: 'captives',
      journeyId: 'j2',
      refs: [c],
    });
    // vybraní lidé – klik bez Shiftu na zajatce výběr nahradí
    const people: VillageTarget = { kind: 'people', ids: [1, 2] };
    expect(nextSelection(people, click(c), false, false, undefined, captivesOf)).toEqual(click(c));
  });

  it('vlastní lidé a zajatci v jednom výběru: Shift + klik přidá zajatce k lidem i lidi k zajatcům', () => {
    const partyOf = (id: number): readonly number[] | null => (id === 7 ? [7, 8] : null);
    const one: VillageTarget = { kind: 'person', id: 3 };
    // k jednomu člověku zajatci jeho skupiny – výběr lidí se zajatci (i s jedním člověkem)
    const mixed = nextSelection(one, click(a), true, false, partyOf, captivesOf);
    expect(mixed).toEqual({
      kind: 'people',
      ids: [3],
      captives: { journeyId: 'j1', refs: [a, b] },
    });
    // Shift + klik na člena skupiny – lidé přibudou, zajatci zůstanou
    const more = nextSelection(mixed, { kind: 'person', id: 7 }, true, false, partyOf, captivesOf);
    expect(more).toEqual({
      kind: 'people',
      ids: [3, 7, 8],
      captives: { journeyId: 'j1', refs: [a, b] },
    });
    // k vybraným zajatcům člověk – lidé se zajatci; ubrat všechny lidi – zbudou zajatci
    const captivesOnly = nextSelection(null, click(a), false, false, partyOf, captivesOf);
    const back = nextSelection(captivesOnly, one, true, false, partyOf, captivesOf);
    expect(back).toEqual(mixed);
    expect(nextSelection(back, one, true, false, partyOf, captivesOf)).toEqual(captivesOnly);
    // ubrat zajatce – zbude člověk sám
    expect(nextSelection(mixed, click(b), true, false, partyOf, captivesOf)).toEqual(one);
    // klik bez Shiftu na člověka – jen on
    expect(nextSelection(mixed, one, false, false, partyOf, captivesOf)).toEqual(one);
    expect(selectedCaptives(more)).toEqual({ journeyId: 'j1', refs: [a, b] });
    expect(selectedCaptives(captivesOnly)).toEqual({ journeyId: 'j1', refs: [a, b] });
    expect(selectedCaptives(one)).toBeNull();
  });

  it('rámeček s lidmi a zajatci přidá obojí; jen zajatci v rámečku – výběr zajatců', () => {
    const boxed: VillageTarget = {
      kind: 'people',
      ids: [3],
      captives: { journeyId: 'j1', refs: [c] },
    };
    const current: VillageTarget = {
      kind: 'people',
      ids: [1, 2],
      captives: { journeyId: 'j1', refs: [a] },
    };
    expect(nextSelection(current, boxed, true)).toEqual({
      kind: 'people',
      ids: [1, 2, 3],
      captives: { journeyId: 'j1', refs: [a, c] },
    });
    const onlyCaptives: VillageTarget = {
      kind: 'people',
      ids: [],
      captives: { journeyId: 'j1', refs: [c] },
    };
    expect(nextSelection(null, onlyCaptives, true)).toEqual({
      kind: 'captives',
      journeyId: 'j1',
      refs: [c],
    });
  });
});

describe('výběr kusů dobytka (plán 2026-12-08-captives-forest-herds – Úloha 15)', () => {
  const sheep = (ids: number[], journeyId = 'j1'): VillageTarget => ({
    kind: 'animals',
    journeyId,
    ids,
    species: 'sheep',
  });
  const village = (slots: number[], species: 'sheep' | 'cow' = 'sheep'): VillageTarget => ({
    kind: 'village-animals',
    species,
    slots,
  });

  it('klik vybere kus, Shift přidá další a vybraný ubere; jiná výprava nahradí kusy výpravy', () => {
    const one = nextSelection(null, sheep([4]), false);
    expect(one).toEqual({ kind: 'herd', herd: { journeyId: 'j1', ids: [4] } });
    const two = nextSelection(one, sheep([5]), true);
    expect(selectedHerd(two)).toEqual({ journeyId: 'j1', ids: [4, 5] });
    expect(selectedHerd(nextSelection(two, sheep([4]), true))).toEqual({
      journeyId: 'j1',
      ids: [5],
    });
    expect(selectedHerd(nextSelection(two, sheep([9], 'j2'), true))).toEqual({
      journeyId: 'j2',
      ids: [9],
    });
    // odebraný poslední kus – nic
    expect(nextSelection(one, sheep([4]), true)).toBeNull();
    // dvojklik (kusy téhož druhu v záběru doplní scéna) – výběr jako klik
    expect(nextSelection(two, sheep([4, 5, 6]), false, true)).toEqual({
      kind: 'herd',
      herd: { journeyId: 'j1', ids: [4, 5, 6] },
    });
  });

  it('kusy vsi: klik vybere kus druhu, Shift přidá a ubere; s kusy výpravy v jednom výběru', () => {
    const one = nextSelection(null, village([2]), false);
    expect(one).toEqual({ kind: 'herd', herd: { ids: [], village: { sheep: [2] } } });
    const more = nextSelection(one, village([0], 'cow'), true);
    expect(selectedHerd(more)).toEqual({ ids: [], village: { sheep: [2], cow: [0] } });
    const less = nextSelection(more, village([2]), true);
    expect(selectedHerd(less)).toEqual({ ids: [], village: { cow: [0] } });
    const mixed = nextSelection(less, sheep([4]), true);
    expect(selectedHerd(mixed)).toEqual({ journeyId: 'j1', ids: [4], village: { cow: [0] } });
    expect(herdInput(selectedHerd(mixed))).toEqual({ animals: [4], villageAnimals: { cow: 1 } });
  });

  it('lidé a kusy v jednom výběru: Shift + klik přidá kus k lidem i lidi ke kusům', () => {
    const partyOf = (id: number): readonly number[] | null => (id === 7 ? [7, 8] : null);
    const one: VillageTarget = { kind: 'person', id: 3 };
    const mixed = nextSelection(one, sheep([4]), true, false, partyOf);
    expect(mixed).toEqual({ kind: 'people', ids: [3], herd: { journeyId: 'j1', ids: [4] } });
    expect(selectedPeopleIds(mixed)).toEqual([3]);
    const more = nextSelection(mixed, { kind: 'person', id: 7 }, true, false, partyOf);
    expect(more).toEqual({ kind: 'people', ids: [3, 7, 8], herd: { journeyId: 'j1', ids: [4] } });
    // člověk ke kusům
    const back = nextSelection(sheep([4]), { kind: 'person', id: 3 }, false);
    expect(back).toEqual({ kind: 'person', id: 3 });
    const herdFirst = nextSelection(null, sheep([4]), false);
    expect(nextSelection(herdFirst, { kind: 'person', id: 3 }, true)).toEqual({
      kind: 'people',
      ids: [3],
      herd: { journeyId: 'j1', ids: [4] },
    });
    // klik bez Shiftu na kus – jen kus; klik do prázdna s Shiftem výběr nechá
    expect(nextSelection(more, sheep([5]), false)).toEqual({
      kind: 'herd',
      herd: { journeyId: 'j1', ids: [5] },
    });
    expect(nextSelection(more, null, true)).toBe(more);
    // ubraný poslední kus – zbudou lidé
    expect(nextSelection(mixed, sheep([4]), true)).toEqual({ kind: 'person', id: 3 });
  });

  it('herdInput: kusy výpravy jako animals, kusy vsi jako villageAnimals po druzích', () => {
    expect(herdInput(null)).toEqual({});
    expect(herdInput({ journeyId: 'j1', ids: [1, 2] })).toEqual({ animals: [1, 2] });
    expect(herdInput({ ids: [], village: { sheep: [0, 3], pig: [] } })).toEqual({
      villageAnimals: { sheep: 2 },
    });
  });

  it('presentTarget: kusy vsi nad počet stáda vypadnou, zmizelé kusy výpravy nechá', () => {
    const v = { dwellings: [], fields: [], livestock: { sheep: 2, goat: 0, pig: 0, cow: 1 } };
    const t: VillageTarget = {
      kind: 'herd',
      herd: { ids: [], village: { sheep: [0, 5], cow: [0] } },
    };
    expect(presentTarget(v as unknown as SceneVillage, t)).toEqual({
      kind: 'herd',
      herd: { ids: [], village: { sheep: [0], cow: [0] } },
    });
    const gone: VillageTarget = { kind: 'herd', herd: { ids: [], village: { goat: [1] } } };
    expect(presentTarget(v as unknown as SceneVillage, gone)).toBeNull();
  });
});

describe('kroužek pod vybranými kusy stáda vsi (Martin 9. 12. 2026)', () => {
  // kusy stád vsi, jak je scéna nakreslila (VillageLivestock.herdAnimals) – druh, pořadí a poloha
  const animals = [
    { species: 'sheep' as const, slot: 0, x: 10, z: 20, hx: 1, hz: 0 },
    { species: 'sheep' as const, slot: 1, x: 12, z: 21, hx: 0, hz: 1 },
    { species: 'goat' as const, slot: 0, x: 14, z: 22, hx: 0, hz: -1 },
    { species: 'cow' as const, slot: 0, x: 30, z: 40, hx: -1, hz: 0 },
  ];

  it('vybrané kusy dostanou kroužek na své poloze a ve svém směru, nevybrané ne', () => {
    const rings = selectedVillageAnimals(animals, { sheep: [1], cow: [0] });
    expect(rings).toEqual([
      { species: 'sheep', x: 12, z: 21, hx: 0, hz: 1 },
      { species: 'cow', x: 30, z: 40, hx: -1, hz: 0 },
    ]);
  });

  it('bez výběru kusů vsi žádný kroužek', () => {
    expect(selectedVillageAnimals(animals, null)).toEqual([]);
    expect(selectedVillageAnimals(animals, {})).toEqual([]);
    expect(selectedVillageAnimals(animals, { goat: [] })).toEqual([]);
  });

  it('kus, který ve stádu už není (pořadí nad počet), kroužek nemá', () => {
    expect(selectedVillageAnimals(animals, { goat: [0, 3] })).toEqual([
      { species: 'goat', x: 14, z: 22, hx: 0, hz: -1 },
    ]);
  });
});
