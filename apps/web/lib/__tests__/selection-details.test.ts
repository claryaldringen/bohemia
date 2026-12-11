import { describe, expect, it } from 'vitest';
import { ABANDON_FOUNDING } from '@bohemia/game';
import type { VillageFieldPart } from '../village-view-types';
import {
  fieldPartName,
  orchardSquareName,
  selectionDetails,
  vineyardSquareName,
} from '../selection-details';
import type { SceneVillage, VillageView } from '../village-view';

const scene: SceneVillage = {
  dwellings: [
    { id: 1, type: 'zemnice', position: { x: 0, z: 0, rotation: 0 }, built: true, progress: 1 },
    {
      id: 2,
      type: 'polozemnice',
      craft: 'smith',
      position: { x: -20, z: 0, rotation: 0 },
      built: true,
      progress: 1,
    },
    {
      id: 9,
      type: 'polozemnice',
      position: { x: 20, z: 0, rotation: 0 },
      built: false,
      // staveniště ve scéně ukazuje samotnou stavbu – dřevo se ještě kácí
      progress: 0.1,
    },
  ],
  fields: [{ id: 5, parts: [] }],
  sacred: {
    oaks: [{ id: 700, x: 40, z: 40 }],
    groves: [{ id: 800, x: -100, z: 60, squares: [] }],
    buildings: [
      { id: 40, kind: 'idol', position: { x: 10, z: 30, rotation: 0 }, built: true, progress: 1 },
      {
        id: 41,
        kind: 'shrine',
        position: { x: 80, z: 0, rotation: 0 },
        built: false,
        progress: 0.2,
      },
      // staveniště čeká na odpověď serveru – je jen ve scéně
      { id: -1, kind: 'idol', position: { x: 0, z: 50, rotation: 0 }, built: false, progress: 0 },
    ],
  },
};

const RELOCATE_OPTION = {
  laborManDays: 60,
  perHa: false,
  perSquare: false,
  upfront: [{ resource: 'wood', amount: 7, missing: 0 }],
  blocked: null,
  affordable: true,
};

const LEAVE_DIRECTIONS = [{ direction: 'N' as const, days: 2, blocked: null }];

const view = {
  people: { children: 2, adults: 4, elders: 0 },
  storesKg: 1000,
  sowingSeed: { crop: 'winter', kg: 120, winter: false },
  meatKg: 0,
  cheeseKg: 0,
  legumesKg: 0,
  applesKg: 0,
  leave: {
    directions: LEAVE_DIRECTIONS,
    cart: null,
    all: { foodKg: 1240, animals: 23, carts: 2 },
  },
  extinct: null,
  abandoned: null,
  journey: null,
  pendingDeparture: null,
  crafts: {
    present: true,
    stocks: { charcoalKg: 40, potteryKg: 12.4, ironBarsKg: 6 },
    needs: { toolsKg: 12, potteryKg: 30 },
    coverage: { tools: 0.5, pottery: 0.41 },
    workshops: [
      {
        dwellingId: 2,
        craft: 'smith',
        activity: 'no-charcoal',
        occupants: 2,
        laborPerDay: 0.9,
        outputPerDayKg: 0.09,
        kilns: [],
        toPlant: 0,
      },
    ],
  },
  households: [
    {
      dwellingId: 1,
      type: 'zemnice',
      occupants: 4,
      capacity: 6,
      full: false,
      overcrowded: false,
      condition: 0.8,
      ages: [27, 26, 15, 3],
      residents: [],
      ageYears: 2,
      relocation: null,
      relocationBlock: null,
    },
    {
      dwellingId: 2,
      type: 'polozemnice',
      craft: 'smith',
      occupants: 2,
      capacity: 8,
      full: false,
      overcrowded: false,
      condition: 1,
      ages: [24, 22],
      residents: [],
      ageYears: 1,
      // kovářova domácnost si staví nový dům (stavba 9 – migration.md)
      relocation: { constructionId: 9, type: 'polozemnice', progress: 0.4, treesToFell: 5 },
      relocationBlock: 'relocating',
    },
  ],
  relocation: {
    zemnice: RELOCATE_OPTION,
    polozemnice: { ...RELOCATE_OPTION, affordable: false },
  },
  constructions: [
    {
      id: 9,
      kind: 'dwelling',
      label: 'Polozemnice',
      progress: 0.4,
      dwellingType: 'polozemnice',
      dwellingId: null,
      relocates: 2,
      fieldId: null,
      treesToFell: 5,
    },
    {
      id: 12,
      kind: 'field',
      label: 'Pole',
      progress: 0.25,
      dwellingType: null,
      dwellingId: null,
      fieldId: 5,
    },
  ],
  fields: [
    {
      id: 5,
      areaM2: 2250,
      fertility: 61.4,
      stages: { sown: 6, founding: 4 },
      surfaces: { meadow: 10 },
      crops: { spring: 1, legume: 1, winter: 4 },
      turn: { winter: 2, spring: 0, resting: 3 },
      ashParts: 0,
      ashBonus: 0,
    },
    {
      id: 6,
      areaM2: 1350,
      fertility: 80,
      stages: { ready: 6 },
      surfaces: { forest: 4, meadow: 1, shrub: 1 },
      crops: {},
      turn: { winter: 0, spring: 0, resting: 0 },
      ashParts: 4,
      ashBonus: 40,
    },
  ],
  cemeteries: [
    {
      id: 30,
      squares: 2,
      built: true,
      progress: 1,
      capacity: 112,
      graves: 72,
      usedPlaces: 72,
      freePlaces: 40,
      yearsLeft: 12.2,
      fenceCondition: 0.62,
      abandoned: true,
      repair: null,
    },
    {
      id: 31,
      squares: 1,
      built: false,
      progress: 0.5,
      capacity: 56,
      graves: 0,
      usedPlaces: 0,
      freePlaces: 56,
      yearsLeft: null,
      fenceCondition: 1,
      abandoned: false,
      repair: null,
    },
  ],
  orchards: [
    {
      id: 60,
      areaM2: 900,
      squares: 4,
      ageYears: 7,
      expectedYieldKg: 81,
      planting: null,
      plantingWaits: false,
    },
    {
      id: 61,
      areaM2: 225,
      squares: 1,
      ageYears: null,
      expectedYieldKg: 0,
      planting: 0.3,
      plantingWaits: true,
    },
  ],
  sacred: {
    oaks: [
      { id: 700, happiness: 5, ageYears: 312, snag: false },
      { id: 701, happiness: 1, ageYears: 1180, snag: true },
    ],
    groves: [{ id: 800, oaks: 11, squares: 9, happiness: 12, ageYears: 254 }],
    buildings: [
      {
        id: 40,
        kind: 'idol',
        built: true,
        happiness: 8,
        progress: 1,
        oaksToFell: 0,
        condition: 0.4,
        abandoned: true,
        repair: null,
      },
      {
        id: 41,
        kind: 'shrine',
        built: false,
        happiness: 25,
        progress: 0.35,
        oaksToFell: 2,
        condition: 1,
        abandoned: false,
        repair: null,
      },
    ],
  },
  hayKg: 3200,
  livestock: {
    herds: { sheep: 9, goat: 3, pig: 7, cow: 4 },
    chickens: 6,
    oxen: 2,
    pastureHa: 41.5,
    grazingHa: 8.4,
    pigForestHa: 30,
    meatNeedKg: 560,
    milkLPerDay: 14.2,
    milkLPerYear: 2900,
  },
  pens: [
    {
      id: 90,
      species: 'cattle',
      built: true,
      progress: 1,
      team: { ageYears: 3, yearsLeft: 7 },
      training: null,
      cows: 4,
      oxen: 2,
      condition: 0.7,
      abandoned: false,
      repair: 0.25,
    },
    {
      id: 91,
      built: false,
      progress: 0.45,
      team: null,
      training: null,
      cows: 0,
      oxen: 0,
      condition: 1,
      abandoned: false,
      repair: null,
    },
  ],
  steward: { on: false, built: [] },
} as unknown as VillageView;

describe('selectionDetails', () => {
  it('bez výběru nic, zaniklý cíl nic', () => {
    expect(selectionDetails(view, scene, null)).toBeNull();
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: 77 })).toBeNull();
    expect(selectionDetails(view, scene, { kind: 'field', id: 77 })).toBeNull();
  });

  it('hotové obydlí: obyvatelé s věkem, stav, stáří', () => {
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: 1 })).toEqual({
      kind: 'dwelling',
      id: 1,
      type: 'zemnice',
      occupants: 4,
      capacity: 6,
      ages: [27, 26, 15, 3],
      residents: [],
      condition: 0.8,
      ageYears: 2,
      full: false,
      overcrowded: false,
      rebuild: null,
      workshop: null,
      manor: null,
      lordWifeHome: null,
      // odejít smí: 4 lidé, unesou 3 od 7 let (75 kg), díl zásob 4/6 by byl víc
      leave: { households: [1], people: 4, foodKg: 75, cart: null, directions: LEAVE_DIRECTIONS },
    });
  });

  it('dvorec nese svíčky pro panel zboží (hides-honey.md – Spotřeba vosku – svíčky)', () => {
    const candles = { stockKg: 0, churchKgPerYear: 2, manorKgPerYear: 1, missing: true };
    const withManor = { ...view, manor: { dwellingId: 1 }, candles } as unknown as VillageView;
    expect(selectionDetails(withManor, scene, { kind: 'dwelling', id: 1 })).toMatchObject({
      candles,
    });
    // jiné obydlí než dvorec svíčky nenese
    const elsewhere = { ...view, manor: { dwellingId: 2 }, candles } as unknown as VillageView;
    expect(selectionDetails(elsewhere, scene, { kind: 'dwelling', id: 1 })).not.toHaveProperty(
      'candles',
    );
  });

  it('odchod s vozem s voly: vůz uveze víc jídla (migration.md – Vůz při odchodu)', () => {
    const withCart = {
      ...view,
      storesKg: 10_000,
      leave: { ...view.leave, cart: 'two-wheel' as const },
    };
    // 3 nosiči po 25 kg + dvoukolák 400 kg; díl zásob 4/6 je víc
    expect(selectionDetails(withCart, scene, { kind: 'dwelling', id: 1 })).toMatchObject({
      leave: { cart: 'two-wheel', foodKg: 475 },
    });
  });

  it('odchází-li celá ves, berou si úplně vše (migration.md – Co si vezmou)', () => {
    const whole = {
      ...view,
      people: { children: 1, adults: 3, elders: 0 },
      leave: { ...view.leave, cart: 'two-wheel' as const },
    };
    // jídlo bez meze nosnosti, zvířata a vozy celé vsi; jeden vůz s voly se neukazuje zvlášť
    expect(selectionDetails(whole, scene, { kind: 'dwelling', id: 1 })).toMatchObject({
      leave: { people: 4, foodKg: 1240, cart: null, all: { animals: 23, carts: 2 } },
    });
    // odejde jen část – beze změny
    const part = selectionDetails(view, scene, { kind: 'dwelling', id: 1 });
    expect(part).toMatchObject({ leave: { people: 4, foodKg: 75 } });
    expect((part as { leave: object }).leave).not.toHaveProperty('all');
  });

  it('obydlí, jehož domácnost se stěhuje: panel bez stěhování a bez Odejít (demolition.md)', () => {
    const details = selectionDetails(view, scene, { kind: 'dwelling', id: 2 });
    expect(details).toMatchObject({ kind: 'dwelling', leave: null });
    expect(details).not.toHaveProperty('relocation');
    expect(details).not.toHaveProperty('relocate');
  });

  it('víc obydlí: domácnosti a lidé, odejít smí jen kdo se nestěhuje (migration.md)', () => {
    expect(selectionDetails(view, scene, { kind: 'dwellings', ids: [1, 2, 77] })).toEqual({
      kind: 'dwellings',
      ids: [1, 2],
      households: 2,
      people: 6,
      // domácnost, která si staví nový dům, zůstává
      leave: { households: [1], people: 4, foodKg: 75, cart: null, directions: LEAVE_DIRECTIONS },
    });
    expect(selectionDetails(view, scene, { kind: 'dwellings', ids: [77, 78] })).toBeNull();
    // jen stěhující se domácnost – odejít nejde
    expect(selectionDetails(view, scene, { kind: 'dwellings', ids: [2, 9] })).toMatchObject({
      leave: null,
    });
  });

  it('dílna: co dělá, práce za den, zásoba výrobku a pokrytí potřeby vsi (crafts.md)', () => {
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: 2 })).toMatchObject({
      kind: 'dwelling',
      id: 2,
      type: 'polozemnice',
      workshop: {
        craft: 'smith',
        activity: 'no-charcoal',
        laborPerDay: 0.9,
        outputPerDayKg: 0.09,
        kilns: [],
        toPlant: 0,
        stockKg: 6,
        coverage: null,
      },
    });
  });

  it('dílna zlata nemá zásobu výrobku ani pokrytí (plán 6)', () => {
    const gold = {
      ...view,
      crafts: {
        ...view.crafts,
        workshops: view.crafts.workshops.map((w) => ({ ...w, craft: 'jeweller' as const })),
      },
    };
    const details = selectionDetails(gold, scene, { kind: 'dwelling', id: 2 });
    expect(details).toMatchObject({
      workshop: { craft: 'jeweller', stockKg: 0, coverage: null },
    });
  });

  it('dílna bez vstupů nedokupuje u souseda (markets.md – Pravidla 1)', () => {
    const sources = [{ product: 'toolsKg' as const, own: false }];
    const withSources = { ...view, crafts: { ...view.crafts, sources } };
    const details = selectionDetails(withSources, scene, { kind: 'dwelling', id: 2 });
    expect(details).toMatchObject({ workshop: { craft: 'smith', activity: 'no-charcoal' } });
    expect(details && 'workshop' in details ? details.workshop : null).not.toHaveProperty('buying');
  });

  it('staveniště: typ, celý průběh i s kácením a stromy ke skácení (bez vsi ze scény)', () => {
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: 9 })).toEqual({
      kind: 'site',
      id: 9,
      type: 'polozemnice',
      craft: null,
      progress: 0.4,
      treesToFell: 5,
      // nový dům kovářovy domácnosti – jde zrušit
      relocates: 2,
    });
    expect(selectionDetails(null, scene, { kind: 'dwelling', id: 9 })).toEqual({
      kind: 'site',
      id: 9,
      type: 'polozemnice',
      craft: null,
      progress: 0.1,
      treesToFell: 0,
      relocates: null,
    });
  });

  it('pole: výměra, úrodnost, díly podle stadia v pořadí, ozim a jař a zakládání', () => {
    expect(selectionDetails(view, scene, { kind: 'field', id: 5 })).toEqual({
      kind: 'field',
      id: 5,
      areaM2: 2250,
      fertility: 61.4,
      stages: [
        { stage: 'founding', count: 4 },
        { stage: 'sown', count: 6 },
      ],
      surfaces: [],
      // pořadí ozim, jař, luštěniny (CROP_ORDER)
      crops: [
        { crop: 'winter', count: 4 },
        { crop: 'spring', count: 1 },
        { crop: 'legume', count: 1 },
      ],
      // na řadě jen nenulové (fields.md – Osevní postup po dílech)
      turn: [{ crop: 'winter', count: 2 }],
      resting: 3,
      // hromada osiva vsi (fields.md – Osivo bez cíle osevu)
      seed: { crop: 'winter', kg: 120, winter: false },
      ashParts: 0,
      ashBonus: 0,
      founding: 0.25,
      fieldIds: view.fields.map((f) => f.id),
    });
  });

  it('všechna pole najednou: počet a součet výměry jen existujících polí', () => {
    const ids = view.fields.map((f) => f.id);
    const total = view.fields.reduce((sum, f) => sum + f.areaM2, 0);
    expect(selectionDetails(view, scene, { kind: 'fields', ids: [...ids, 777] })).toEqual({
      kind: 'fields',
      ids,
      areaM2: total,
    });
    expect(selectionDetails(view, scene, { kind: 'fields', ids: [777] })).toBeNull();
  });

  it('pole z vymýceného lesa: díly podle povrchu v pořadí louka, křoviny, les a popel', () => {
    const details = selectionDetails(view, scene, { kind: 'field', id: 6 });
    expect(details).toMatchObject({
      kind: 'field',
      surfaces: [
        { surface: 'meadow', count: 1 },
        { surface: 'shrub', count: 1 },
        { surface: 'forest', count: 4 },
      ],
      crops: [],
      ashParts: 4,
      ashBonus: 40,
      founding: null,
    });
  });
});

describe('selectionDetails – díl pole a čtverec sadu (klik – fields.md, Co hráč vidí)', () => {
  const partScene: SceneVillage = {
    dwellings: [
      {
        id: 1,
        type: 'polozemnice',
        position: { x: 0, z: 0, rotation: 0 },
        built: true,
        progress: 1,
      },
    ],
    fields: [
      {
        id: 5,
        parts: [
          {
            id: 51,
            cell: { x: 2, y: 0 },
            x: 37.5,
            z: 7.5,
            size: 15,
            stage: 'sown',
            look: 'ripe',
            crop: 'legume',
          },
          {
            id: 52,
            cell: { x: 3, y: 0 },
            x: 52.5,
            z: 7.5,
            size: 15,
            stage: 'meadow',
            look: 'meadow',
            overgrowth: 2,
            grazed: true,
          },
        ],
      },
    ],
    orchards: [
      {
        id: 60,
        squares: [
          { cell: { x: 0, y: 4 }, x: 7.5, z: 67.5, size: 15, planting: 1, growth: 1, fruit: false },
        ],
      },
    ],
  };
  const partView = {
    fields: [
      {
        id: 5,
        parts: [
          {
            id: 51,
            fertility: 48,
            naturalFertility: 64,
            ashBonus: 20,
            walkM: 85,
            holding: 1,
            sownYears: 1,
            work: {
              crop: {
                crop: 'legume',
                prep: { task: 'plough', share: 1 },
                sow: 1,
                harvest: 0.4,
              },
            },
            next: 'fallow',
            rest: { share: 0.81, years: 8 },
          },
          {
            id: 52,
            areaM2: 180,
            fertility: 70,
            walkM: 120,
            fallowYears: 6,
            work: { mow: 0.25 },
            next: 'fallow',
            rest: { share: 0.77, years: 7 },
          },
        ],
      },
    ],
    orchards: [
      {
        id: 60,
        cells: [
          {
            cell: { x: 0, y: 4 },
            areaM2: 225,
            ageYears: 53,
            expectedYieldKg: 40,
            planting: null,
            plantingWaits: false,
            renewal: true,
            walkM: 40,
          },
        ],
      },
    ],
    steward: { on: false, built: [] },
  } as unknown as VillageView;

  it('osetý díl: co je vidět ze scény, čísla dílu z pohledu, dům hospodářství', () => {
    const details = selectionDetails(partView, partScene, {
      kind: 'field-part',
      id: 5,
      cell: { x: 2, y: 0 },
    });
    expect(details).toEqual({
      kind: 'field-part',
      id: 5,
      cell: { x: 2, y: 0 },
      partId: 51,
      abandoned: false,
      abandonBlock: null,
      look: 'ripe',
      stage: 'sown',
      legume: true,
      flax: false,
      bloom: false,
      ploughed: false,
      // celý čtverec – výměra ze strany čtverce ve scéně
      areaM2: 225,
      fertility: 48,
      naturalFertility: 64,
      ashBonus: 20,
      surface: 'meadow',
      walkM: 85,
      holding: { dwellingId: 1, type: 'polozemnice' },
      sownYears: 1,
      fallowYears: null,
      overgrowthYears: 0,
      grazed: null,
      crop: { crop: 'legume', prep: { task: 'plough', share: 1 }, sow: 1, harvest: 0.4 },
      mow: null,
      next: 'fallow',
      rest: { share: 0.81, years: 8 },
      founding: null,
      fieldIds: [5],
    });
    expect(fieldPartName(details as Extract<typeof details, { kind: 'field-part' }>)).toBe(
      'Zralé luštěniny',
    );
  });

  it('opuštěný díl a nezaložený díl (fields.md – Opuštěný díl)', () => {
    const withPart = (over: Partial<VillageFieldPart>): VillageView => ({
      ...partView,
      fields: partView.fields.map((f) => ({
        ...f,
        parts: f.parts.map((p) => (p.id === 52 ? { ...p, ...over } : p)),
      })),
    });
    const target = { kind: 'field-part' as const, id: 5, cell: { x: 3, y: 0 } };
    expect(selectionDetails(withPart({ abandoned: true }), partScene, target)).toMatchObject({
      partId: 52,
      abandoned: true,
      abandonBlock: null,
    });
    const founding = { progress: 0.5, laborLeft: 3, trees: 0 };
    expect(selectionDetails(withPart({ founding }), partScene, target)).toMatchObject({
      abandoned: false,
      abandonBlock: ABANDON_FOUNDING,
    });
  });

  it('příloh: roky ladem, zarůstání a pastva ze scény, seč; bez hospodářství', () => {
    const details = selectionDetails(partView, partScene, {
      kind: 'field-part',
      id: 5,
      cell: { x: 3, y: 0 },
    });
    expect(details).toMatchObject({
      areaM2: 180,
      naturalFertility: 70,
      holding: null,
      fallowYears: 6,
      overgrowthYears: 2,
      grazed: true,
      crop: null,
      mow: 0.25,
      next: 'fallow',
      rest: { share: 0.77, years: 7 },
    });
  });

  it('zaniklý díl, díl bez údajů v pohledu a ves bez pohledu nic', () => {
    const gone = { kind: 'field-part', id: 5, cell: { x: 9, y: 9 } } as const;
    expect(selectionDetails(partView, partScene, gone)).toBeNull();
    const part = { kind: 'field-part', id: 5, cell: { x: 2, y: 0 } } as const;
    expect(selectionDetails(null, partScene, part)).toBeNull();
    const empty = { fields: [{ id: 5, parts: [] }], orchards: [] } as unknown as VillageView;
    expect(selectionDetails(empty, partScene, part)).toBeNull();
  });

  it('čtverec sadu: výměra, stáří, úroda čtverce, obnova', () => {
    const target = { kind: 'orchard-square', id: 60, cell: { x: 0, y: 4 } } as const;
    expect(selectionDetails(partView, partScene, target)).toEqual({
      kind: 'orchard-square',
      id: 60,
      cell: { x: 0, y: 4 },
      areaM2: 225,
      ageYears: 53,
      expectedYieldKg: 40,
      planting: null,
      plantingWaits: false,
      renewal: true,
      walkM: 40,
    });
    expect(selectionDetails(partView, partScene, { ...target, cell: { x: 1, y: 4 } })).toBeNull();
  });

  it('název dílu podle vzhledu, zakládaný a připravený podle stadia; čtverec sadu podle stáří', () => {
    const name = (over: Partial<Parameters<typeof fieldPartName>[0]>): string =>
      fieldPartName({
        look: 'green',
        stage: 'sown',
        legume: false,
        flax: false,
        ploughed: false,
        ...over,
      });
    expect(name({})).toBe('Zelené obilí');
    expect(name({ look: 'plowed' })).toBe('Zkopáno');
    // len (fields.md – Len): zelený, v červnu kvetoucí, zralý, trhání
    expect(name({ flax: true })).toBe('Zelený len');
    expect(name({ flax: true, bloom: true })).toBe('Kvetoucí len');
    expect(name({ flax: true, look: 'ripe' })).toBe('Zralý len');
    expect(name({ flax: true, look: 'harvesting' })).toBe('Trhání lnu');
    expect(name({ look: 'plowed', ploughed: true })).toBe('Zoráno');
    expect(name({ look: 'bare', stage: 'founding' })).toBe('Zakládá se');
    expect(name({ look: 'bare', stage: 'ready' })).toBe('Připraveno k osevu');
    expect(name({ look: null, stage: 'meadow' })).toBe('Příloh – pastvina');
    expect(name({ look: 'young-forest', stage: 'young-forest' })).toBe('Mladý les');
    const square = (over: Partial<Parameters<typeof orchardSquareName>[0]>): string =>
      orchardSquareName({ planting: null, renewal: false, ageYears: 20, ...over });
    expect(square({})).toBe('Jabloně');
    expect(square({ ageYears: 3 })).toBe('Mladé jabloně');
    expect(square({ ageYears: 51 })).toBe('Staré jabloně');
    expect(square({ renewal: true })).toBe('Staré jabloně');
    expect(square({ planting: 0.2, ageYears: null })).toBe('Výsadba jabloní');
    expect(square({ planting: 0.2, renewal: true, ageYears: null })).toBe('Obnova jabloní');
  });
});

describe('selectionDetails – hřbitov', () => {
  it('hroby a odhad v letech; zakládaný jen s průběhem založení', () => {
    expect(selectionDetails(view, scene, { kind: 'cemetery', id: 30 })).toEqual({
      kind: 'cemetery',
      id: 30,
      squares: 2,
      capacity: 112,
      graves: 72,
      usedPlaces: 72,
      freePlaces: 40,
      yearsLeft: 12.2,
      built: true,
      building: null,
      condition: 0.62,
      abandoned: true,
      repair: null,
    });
    expect(selectionDetails(view, scene, { kind: 'cemetery', id: 31 })).toMatchObject({
      built: false,
      building: 0.5,
    });
    expect(selectionDetails(view, scene, { kind: 'cemetery', id: 99 })).toBeNull();
  });
});

describe('selectionDetails – sad', () => {
  it('výměra, stáří, úroda příští sklizně; vysazovaný s průběhem výsadby', () => {
    expect(selectionDetails(view, scene, { kind: 'orchard', id: 60 })).toEqual({
      kind: 'orchard',
      id: 60,
      areaM2: 900,
      ageYears: 7,
      expectedYieldKg: 81,
      planting: null,
      plantingWaits: false,
    });
    expect(selectionDetails(view, scene, { kind: 'orchard', id: 61 })).toMatchObject({
      ageYears: null,
      planting: 0.3,
      plantingWaits: true,
    });
    expect(selectionDetails(view, scene, { kind: 'orchard', id: 99 })).toBeNull();
  });
});

describe('selectionDetails – posvátná místa', () => {
  it('posvátný dub a háj: kolik přidávají štěstí a stáří dubu, háj i počet dubů', () => {
    expect(selectionDetails(view, scene, { kind: 'sacred-oak', id: 700 })).toEqual({
      kind: 'sacred-oak',
      id: 700,
      happiness: 5,
      ageYears: 312,
      snag: false,
    });
    expect(selectionDetails(view, scene, { kind: 'sacred-oak', id: 701 })).toEqual({
      kind: 'sacred-oak',
      id: 701,
      happiness: 1,
      ageYears: 1180,
      snag: true,
    });
    expect(selectionDetails(view, scene, { kind: 'grove', id: 800 })).toEqual({
      kind: 'grove',
      id: 800,
      oaks: 11,
      happiness: 12,
      ageYears: 254,
    });
    expect(selectionDetails(view, scene, { kind: 'sacred-oak', id: 1 })).toBeNull();
    expect(selectionDetails(view, scene, { kind: 'grove', id: 1 })).toBeNull();
  });

  it('modla hotová, svatyně ve stavbě s průběhem i kácením, staveniště jen ve scéně', () => {
    expect(selectionDetails(view, scene, { kind: 'sacred', id: 40 })).toEqual({
      kind: 'sacred',
      id: 40,
      type: 'idol',
      happiness: 8,
      building: null,
      oaksToFell: 0,
      condition: 0.4,
      abandoned: true,
      repair: null,
    });
    expect(selectionDetails(view, scene, { kind: 'sacred', id: 41 })).toEqual({
      kind: 'sacred',
      id: 41,
      type: 'shrine',
      happiness: 25,
      building: 0.35,
      oaksToFell: 2,
      condition: 1,
      abandoned: false,
      repair: null,
    });
    expect(selectionDetails(view, scene, { kind: 'sacred', id: -1 })).toEqual({
      kind: 'sacred',
      id: -1,
      type: 'idol',
      happiness: 8,
      building: 0,
      oaksToFell: 0,
      condition: 1,
      abandoned: false,
      repair: null,
    });
    expect(selectionDetails(view, scene, { kind: 'sacred', id: 99 })).toBeNull();
  });

  it('ohrada: zvířata, seno, stádo jen druhu ohrady, voli a důvod, proč výcvik nejde', () => {
    expect(selectionDetails(view, scene, { kind: 'pen', id: 90 })).toEqual({
      kind: 'pen',
      id: 90,
      species: 'cattle',
      built: true,
      progress: 1,
      oxen: 2,
      oxenVillage: null,
      cows: 4,
      // jen stádo druhu ohrady (skot = krávy); slepice, pastva a mléko vsi v panelu nejsou
      herd: { species: 'cow', count: 4 },
      team: { ageYears: 3, yearsLeft: 7 },
      training: null,
      hayKg: 3200,
      horses: null,
      condition: 0.7,
      abandoned: false,
      repair: 0.25,
    });
    // ohrada koní nese koně vsi (horses.md – Co hráč vidí); jezdec nese svého koně
    const horses = {
      count: 1,
      kinds: { riding: 1, mares: 0, foals: 0 },
      places: 4,
      wanted: { riding: 1, mares: 1, foals: 0 },
      overRoom: false,
      fed: false,
      grainKgPerDay: 1.5,
      ungrained: true,
      hayWinterKg: 1057,
      horses: [
        {
          id: 7,
          kind: 'riding' as const,
          ageYears: 5,
          training: 0.2,
          stallion: true,
          penId: 90,
          riderId: 10,
        },
      ],
    };
    const stud = {
      ...view,
      horses,
      pens: view.pens.map((p) => (p.id === 90 ? { ...p, species: 'horse' as const } : p)),
    };
    expect(selectionDetails(stud, scene, { kind: 'pen', id: 90 })).toMatchObject({ horses });
    expect(selectionDetails(view, scene, { kind: 'pen', id: 90 })).toMatchObject({ horses: null });
    expect(selectionDetails(view, scene, { kind: 'pen', id: 91 })).toMatchObject({
      kind: 'pen',
      built: false,
      progress: 0.45,
    });
    expect(selectionDetails(view, scene, { kind: 'pen', id: 99 })).toBeNull();
    expect(selectionDetails(null, scene, { kind: 'pen', id: 90 })).toBeNull();
  });
});

describe('selectionDetails – rudiště (crafts.md – Uhlí a ruda kováře)', () => {
  const site = {
    workshopId: 2,
    leftKg: 2140,
    depositKg: 3000,
    heapKg: 35,
    stockKg: 96,
    walkM: 186,
    pits: 3,
    workers: [{ age: 41, craftsman: true, digs: true, carries: false, rides: false }],
    cart: false,
  };
  const withOre: SceneVillage = {
    ...scene,
    oreSites: [{ dwellingId: 2, x: 30, z: -40, heapKg: 35, digging: true }],
  };
  const oreView = { oreSites: [site] } as unknown as VillageView;

  it('údaje rudiště z pohledu na ves podle kovárny; bez rudiště ve scéně nebo v pohledu nic', () => {
    expect(selectionDetails(oreView, withOre, { kind: 'ore-site', id: 2 })).toEqual({
      kind: 'ore-site',
      ...site,
    });
    expect(selectionDetails(oreView, scene, { kind: 'ore-site', id: 2 })).toBeNull();
    expect(selectionDetails(null, withOre, { kind: 'ore-site', id: 2 })).toBeNull();
    expect(
      selectionDetails({} as unknown as VillageView, withOre, { kind: 'ore-site', id: 2 }),
    ).toBeNull();
  });

  it('hliniště hrnčíře (crafts.md – Hlína hrnčíře) z `claySites`, ne z rudišť', () => {
    const clay = { ...site, workshopId: 3, depositKg: 20000, leftKg: 17460 };
    const withClay: SceneVillage = {
      ...withOre,
      oreSites: [
        ...withOre.oreSites!,
        { dwellingId: 3, x: 60, z: -40, heapKg: 260, digging: false, clay: true },
      ],
    };
    const view = { oreSites: [site], claySites: [clay] } as unknown as VillageView;
    expect(selectionDetails(view, withClay, { kind: 'clay-site', id: 3 })).toEqual({
      kind: 'clay-site',
      ...clay,
    });
    // dílna hrnčíře nemá rudiště, kovárna hliniště
    expect(selectionDetails(view, withClay, { kind: 'ore-site', id: 3 })).toBeNull();
    expect(selectionDetails(view, withClay, { kind: 'clay-site', id: 2 })).toBeNull();
    expect(selectionDetails(view, withOre, { kind: 'clay-site', id: 3 })).toBeNull();
  });
});

describe('selectionDetails – správce (steward.md – Co hráč vidí)', () => {
  it('stavba s id ve view.steward.built nese značku, ostatní ne', () => {
    const stewarded = { ...view, steward: { on: true, built: [2] } } as VillageView;
    expect(selectionDetails(stewarded, scene, { kind: 'dwelling', id: 2 })?.stewardBuilt).toBe(
      true,
    );
    expect(selectionDetails(stewarded, scene, { kind: 'dwelling', id: 1 })?.stewardBuilt).toBe(
      undefined,
    );
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: 2 })?.stewardBuilt).toBe(
      undefined,
    );
  });

  it('značku nese i posvátná stavba a humno', () => {
    const stewarded = { ...view, steward: { on: true, built: [40] } } as VillageView;
    expect(selectionDetails(stewarded, scene, { kind: 'sacred', id: 40 })?.stewardBuilt).toBe(true);
  });

  it('přepínač správce jen u dvorce vojvody, ne u běžného obydlí', () => {
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: 1 })?.steward).toBeUndefined();
  });
});

describe('selectionDetails – hromada klád (forest.md – Mýcení a hromada klád)', () => {
  const target = { kind: 'log-pile', id: 41 } as const;

  it('ukáže, kolik klád na hromadě leží; zaniklá hromada nic', () => {
    const pileScene: SceneVillage = {
      ...scene,
      logStacks: [{ id: 41, x: 60, z: 40, logs: 17 }],
    };
    expect(selectionDetails(view, pileScene, target)).toEqual({
      kind: 'log-pile',
      id: 41,
      logs: 17,
    });
    expect(selectionDetails(view, scene, target)).toBeNull();
  });
});

describe('selectionDetails – víc vybraných lidí', () => {
  const person = (id: number, role: 'villager' | 'wife', expedition?: object): object => ({
    id,
    age: 30,
    sex: role === 'wife' ? 'female' : 'male',
    home: 1,
    role,
    ...(expedition ? { expedition } : {}),
  });

  it('jezdec na koni a žena: síla = strengthMounted + 0, řada portrétů a stavy tlačítek', () => {
    const withPeople = {
      ...scene,
      labor: {
        persons: [
          person(5, 'villager', { rider: true, inParty: true, strength: 3 }),
          person(6, 'wife', { strength: 0 }),
        ],
      },
    } as unknown as SceneVillage;
    const parties = [
      {
        id: 1,
        phase: 'out',
        controllable: true,
        leaderId: 5,
        waitDaysLeft: null,
        horseWork: null,
        groups: [{ id: 0, cell: { x: 2, y: 2 }, pos: { x: 0, z: 0 }, goal: null, arrived: true }],
        people: [
          {
            personId: 5,
            group: 0,
            lord: false,
            rider: true,
            mounted: true,
            horse: 'ridden',
            horseId: 9,
            wounded: false,
            strength: 4.5,
            female: false,
            child: false,
          },
        ],
      },
    ] as unknown as Parameters<typeof selectionDetails>[5];
    const details = selectionDetails(
      view,
      withPeople,
      { kind: 'people', ids: [5, 6] },
      null,
      null,
      parties,
      [],
      { x: 1, y: 1 },
    );
    expect(details).toMatchObject({ kind: 'people', strength: 4.5 });
    if (details?.kind !== 'people') throw new Error('people');
    expect(details.people.map((p) => p.id)).toEqual([5, 6]);
    expect(details.states).toEqual([
      expect.objectContaining({ personId: 5, mounted: true, inParty: true, atHomeMap: false }),
      expect.objectContaining({ personId: 6, rider: false, inParty: false }),
    ]);
  });

  it('vozy (Úloha B2): vybraný vůz doma bez obilí (bez volů zašedlý), vůz skupiny s obilím', () => {
    const withCarts = {
      ...scene,
      labor: { persons: [person(5, 'villager'), person(6, 'villager')] },
      carts: [
        { id: 7, kind: 'four-wheel', x: 0, z: 0, condition: 1, job: null },
        { id: 8, kind: 'two-wheel', x: 0, z: 0, condition: 1, job: null, unhitched: true },
      ],
    } as unknown as SceneVillage;
    const member = { group: 1, lord: false, rider: false, mounted: false, horse: null };
    const parties = [
      {
        id: 1,
        phase: 'out',
        groups: [{ id: 1, cell: { x: 2, y: 2 }, pos: { x: 0, z: 0 }, goal: null, arrived: true }],
        people: [{ ...member, personId: 6, strength: 0.4 }],
        foodDays: 40,
        carts: [
          { cartId: 3, kind: 'two-wheel', group: 1, foodKg: 312.6 },
          { cartId: 4, kind: 'two-wheel', group: 2, foodKg: 400 },
        ],
      },
    ] as unknown as Parameters<typeof selectionDetails>[5];
    const details = selectionDetails(
      view,
      withCarts,
      { kind: 'people', ids: [5, 6], carts: [7, 8, 9] },
      null,
      null,
      parties,
      [],
      { x: 1, y: 1 },
    );
    if (details?.kind !== 'people') throw new Error('people');
    expect(details.carts).toEqual([
      { id: 7, kind: 'four-wheel', foodKg: null, unhitched: false },
      { id: 8, kind: 'two-wheel', foodKg: null, unhitched: true },
      { id: 3, kind: 'two-wheel', foodKg: 313, unhitched: false },
    ]);
  });

  it('služba svolaných (groups.md – 12k): nejdřívější konec služby ve skupinách vybraných lidí', () => {
    const withPeople = {
      ...scene,
      labor: { persons: [person(5, 'villager'), person(6, 'villager')] },
    } as unknown as SceneVillage;
    const member = { group: 1, lord: false, rider: false, mounted: false, horse: null };
    const party = (id: number, personId: number, serviceUntil?: number) => ({
      id,
      phase: 'out',
      groups: [{ id, cell: { x: 2, y: 2 }, pos: { x: 0, z: 0 }, goal: null, arrived: true }],
      people: [{ ...member, group: id, personId, strength: 0.4 }],
      ...(serviceUntil === undefined ? {} : { serviceUntil }),
    });
    const pick = (parties: unknown[], ids: number[]) =>
      selectionDetails(
        view,
        withPeople,
        { kind: 'people', ids },
        null,
        null,
        parties as Parameters<typeof selectionDetails>[5],
        [],
        { x: 1, y: 1 },
      );
    const both = pick([party(1, 5, 90), party(2, 6, 70)], [5, 6]);
    if (both?.kind !== 'people') throw new Error('people');
    expect(both.serviceUntil).toBe(70);
    const none = pick([party(1, 5)], [5]);
    if (none?.kind !== 'people') throw new Error('people');
    expect(none.serviceUntil).toBeUndefined();
  });

  it('lidé se zajatci: pouta s počtem zajatců, kteří ve skupině ještě jsou; tlačítka i jim', () => {
    const withPeople = {
      ...scene,
      labor: { persons: [person(5, 'villager')] },
    } as unknown as SceneVillage;
    const member = { group: 1, lord: false, rider: false, mounted: false, horse: null };
    const captive = { group: 1, female: true, child: false, wounded: false, homeVillageId: 'vk' };
    const parties = [
      {
        id: 1,
        phase: 'out',
        groups: [{ id: 1, cell: { x: 2, y: 2 }, pos: { x: 0, z: 0 }, goal: null, arrived: true }],
        people: [{ ...member, personId: 5, strength: 1 }],
        captives: [{ ...captive, villageId: 'vk', personId: 5, sinceDay: 1 }],
      },
    ] as unknown as Parameters<typeof selectionDetails>[5];
    const refs = [
      { villageId: 'vk', personId: 5 },
      { villageId: 'vk', personId: 9 },
    ];
    const details = selectionDetails(
      view,
      withPeople,
      { kind: 'people', ids: [5], captives: { journeyId: 'j1', refs } },
      null,
      null,
      parties,
      [],
      { x: 1, y: 1 },
    );
    if (details?.kind !== 'people') throw new Error('people');
    expect(details.captives).toBe(1);
    expect(details.states.map((s) => [s.personId, s.captive === true])).toEqual([
      [5, false],
      [5, true],
    ]);
  });

  it('kostel s lidmi výpravy (plán 2026-12-10-church-attack – Úloha 11): počet lidí v hloučcích v kostele', () => {
    const church = {
      id: 7,
      type: 'chancel',
      dims: { kind: 'long', width: 5, length: 8, height: 7 },
      position: { x: 60, z: 0, rotation: 0 },
      progress: { foundation: 1, walls: 1, roof: 1, decor: 1 },
      decorated: false,
      built: true,
      priest: true,
      graves: 0,
    } as const;
    const villageChurch = {
      id: 7,
      type: 'chancel',
      dims: church.dims,
      built: true,
      decorated: false,
      capacity: 30,
      coverage: 1,
      graves: { used: 0, total: 20 },
      priest: true,
    } as const;
    const withChurch = { ...scene, churches: [church] } as SceneVillage;
    const churchView = {
      ...view,
      id: 'v-church',
      churches: [villageChurch],
    } as unknown as VillageView;
    const member = (personId: number, group: number) => ({ personId, group });
    const inChurch = { villageId: churchView.id, churchId: 7 };
    const parties = [
      {
        id: 1,
        groups: [
          { id: 0, church: inChurch },
          { id: 1, church: { ...inChurch, churchId: 8 } },
          { id: 2 },
        ],
        people: [member(5, 0), member(6, 0), member(7, 1), member(8, 2)],
      },
      { id: 2, groups: [{ id: 0, church: inChurch }], people: [member(9, 0)] },
    ] as unknown as Parameters<typeof selectionDetails>[5];
    const target = { kind: 'church', id: 7 } as const;
    expect(selectionDetails(churchView, withChurch, target, null, null, parties)).toMatchObject({
      kind: 'church',
      inside: 3,
    });
    expect(selectionDetails(churchView, withChurch, target)).not.toHaveProperty('inside');
  });

  it('dům se zajatci (groups.md, řádky 41–45): pouta s počtem těch uvnitř; vybraní zajatci v domě ne', () => {
    const captive = { group: 2, female: true, child: false, wounded: false, homeVillageId: 'vk' };
    const inside = { villageId: view.id, dwellingId: 1 };
    const parties = [
      {
        id: 1,
        phase: 'out',
        groups: [{ id: 2, cell: { x: 2, y: 2 }, pos: { x: 0, z: 0 }, goal: null, arrived: true }],
        people: [],
        captives: [
          { ...captive, villageId: 'vk', personId: 5, sinceDay: 1, inside },
          { ...captive, villageId: 'vk', personId: 6, sinceDay: 1, inside },
          {
            ...captive,
            villageId: 'vk',
            personId: 7,
            sinceDay: 1,
            inside: { ...inside, dwellingId: 2 },
          },
        ],
      },
    ] as unknown as Parameters<typeof selectionDetails>[5];
    const house = (id: number) =>
      selectionDetails(view, scene, { kind: 'dwelling', id }, null, null, parties);
    expect(house(1)).toMatchObject({ kind: 'dwelling', captives: 2 });
    expect(house(2)).toMatchObject({ kind: 'dwelling', captives: 1 });
    expect(selectionDetails(view, scene, { kind: 'dwelling', id: 1 })).not.toHaveProperty(
      'captives',
    );
    // zajatci v domě ve scéně nejsou – výběr zajatců je už nemá
    const refs = [{ villageId: 'vk', personId: 5 }];
    const target = { kind: 'captives', journeyId: 'j1', refs } as const;
    expect(selectionDetails(view, scene, target, null, null, parties)).toBeNull();
  });
});

describe('selectionDetails – vinice', () => {
  const vineyardScene = {
    dwellings: [],
    fields: [],
    vineyards: [
      {
        id: 7,
        squares: [
          { cell: { x: 3, y: 4 }, x: 52.5, z: 67.5, size: 15, planting: 1, stage: 'adult' },
        ],
      },
    ],
  } as unknown as SceneVillage;
  const vineyardView = {
    fields: [],
    orchards: [],
    constructions: [],
    steward: { on: false, built: [] },
    vineyards: [
      {
        id: 7,
        areaM2: 450,
        sunnyM2: 225,
        squares: 2,
        ageYears: 3,
        expectedYieldL: 80,
        planting: null,
        plantingWaits: false,
        cells: [
          {
            cell: { x: 3, y: 4 },
            areaM2: 225,
            year: 3,
            expectedYieldL: 54,
            sunny: true,
            planting: null,
            plantingWaits: false,
            walkM: 40,
          },
        ],
      },
    ],
  } as unknown as VillageView;

  it('čtverec vinice: rok, úroda v litrech, svah ke slunci, chůze', () => {
    const target = { kind: 'vineyard-square', id: 7, cell: { x: 3, y: 4 } } as const;
    expect(selectionDetails(vineyardView, vineyardScene, target)).toEqual({
      kind: 'vineyard-square',
      id: 7,
      cell: { x: 3, y: 4 },
      areaM2: 225,
      year: 3,
      expectedYieldL: 54,
      sunny: true,
      planting: null,
      plantingWaits: false,
      walkM: 40,
    });
    expect(
      selectionDetails(vineyardView, vineyardScene, { ...target, cell: { x: 9, y: 9 } }),
    ).toBeNull();
  });

  it('celá vinice: výměra, svah ke slunci, stáří, úroda', () => {
    expect(
      selectionDetails(vineyardView, vineyardScene, { kind: 'vineyard', id: 7 }),
    ).toMatchObject({
      kind: 'vineyard',
      id: 7,
      areaM2: 450,
      sunnyM2: 225,
      ageYears: 3,
      expectedYieldL: 80,
      planting: null,
    });
  });

  it('název čtverce: výsadba, mladá vinice v 1.–2. roce, jinak vinice', () => {
    expect(vineyardSquareName({ planting: 0.4, year: null })).toBe('Výsadba vinice');
    expect(vineyardSquareName({ planting: null, year: 2 })).toBe('Mladá vinice');
    expect(vineyardSquareName({ planting: null, year: 3 })).toBe('Vinice');
  });
});

describe('selectionDetails – šípy vybraných střelců (archery.md – Co hráč vidí)', () => {
  it('součet šípů střelců: doma z toulce osoby, ve výpravě z toulce člena; bez luku nic', () => {
    const withPeople = {
      ...scene,
      labor: {
        persons: [
          {
            id: 5,
            age: 30,
            sex: 'male',
            home: 1,
            role: 'villager',
            bow: { quiver: 16, capacity: 24, minChance: 0.25 },
          },
          {
            id: 6,
            age: 30,
            sex: 'male',
            home: 1,
            role: 'villager',
            bow: { quiver: 24, capacity: 24, minChance: 1 / 6 },
          },
          { id: 7, age: 30, sex: 'male', home: 1, role: 'villager', noBow: true },
          {
            id: 8,
            age: 30,
            sex: 'male',
            home: 1,
            role: 'villager',
            bow: { quiver: 24, capacity: 24, minChance: 1 / 6 },
          },
        ],
      },
    } as unknown as SceneVillage;
    const parties = [
      {
        id: 1,
        phase: 'out',
        controllable: true,
        leaderId: 8,
        waitDaysLeft: null,
        horseWork: null,
        groups: [{ id: 0, cell: { x: 2, y: 2 }, pos: { x: 0, z: 0 }, goal: null, arrived: true }],
        people: [
          {
            personId: 8,
            group: 0,
            lord: false,
            rider: false,
            mounted: false,
            horse: null,
            horseId: null,
            wounded: false,
            strength: 2,
            female: false,
            child: false,
            bow: true,
            quiver: 10,
          },
        ],
      },
    ] as unknown as Parameters<typeof selectionDetails>[5];
    const details = selectionDetails(
      view,
      withPeople,
      { kind: 'people', ids: [5, 6, 7, 8] },
      null,
      null,
      parties,
      [],
      { x: 1, y: 1 },
    );
    if (details?.kind !== 'people') throw new Error('people');
    // 16 + 24 doma, 10 ve výpravě (toulec člena, ne osoby ve vsi); 7 bez luku
    expect(details.arrows).toBe(50);
    expect(details.archers).toBe(3);
  });

  it('bez střelců žádné šípy; jeden střelec – ukáže se i jeho počet', () => {
    const none = {
      ...scene,
      labor: { persons: [{ id: 5, age: 30, sex: 'male', home: 1, role: 'villager' }] },
    } as unknown as SceneVillage;
    const details = selectionDetails(view, none, { kind: 'people', ids: [5] });
    if (details?.kind !== 'people') throw new Error('people');
    expect(details.arrows).toBeUndefined();
    expect(details.archers).toBeUndefined();
  });
});
