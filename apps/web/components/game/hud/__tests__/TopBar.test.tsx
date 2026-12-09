import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { VillageView } from '@/lib/village-view';
import {
  FieldCapacityTooltip,
  HappinessTooltip,
  LaborTooltip,
  fieldCapacityShort,
  housingState,
  PeopleCount,
  PeopleTooltip,
  peopleLabel,
  TopBar,
  satiationRows,
  satiationState,
  sheavesName,
  showsHay,
  showsWine,
  WineTooltip,
} from '../TopBar';

// Horní lišta (diet.md, oxen.md): barva nasycení podle energie, nasycení v procentech s rozpisem
// po složkách stravy, seno, luštěniny.

const NO_PARTS: VillageView['diet']['parts'] = {
  grain: 0,
  legumes: 0,
  freshMeat: 0,
  smokedMeat: 0,
  fish: 0,
  game: 0,
  milk: 0,
  cheese: 0,
  eggs: 0,
  fruit: 0,
  honey: 0,
  wine: 0,
};

const diet = (energy: number): VillageView['diet'] => ({
  energy,
  parts: {
    ...NO_PARTS,
    grain: 0.5,
    legumes: 0.08,
    smokedMeat: 0.1,
    fish: 0.07,
    milk: 0.06,
    cheese: 0.04,
    eggs: 0.04,
  },
});

describe('satiationState – barva ikony podle energie, ne nasycení', () => {
  it('ves jen s obilím (nasycení ≈ 80 %) je sytá, když má dost energie', () => {
    expect(satiationState({ diet: diet(1), hungry: false, starving: false })).toBe('fed');
  });

  it('hlad: energie pod plným přídělem nebo ves hladoví podle výhledu', () => {
    expect(satiationState({ diet: diet(0.9), hungry: false, starving: false })).toBe('hungry');
    expect(satiationState({ diet: diet(1), hungry: true, starving: false })).toBe('hungry');
  });

  it('velký hlad: energie pod 60 % nebo lidé umírají hlady', () => {
    expect(satiationState({ diet: diet(0.5), hungry: true, starving: false })).toBe('starving');
    expect(satiationState({ diet: diet(0.8), hungry: true, starving: true })).toBe('starving');
  });
});

// Martin 6. 12. 2026: „z nasycení vynech energii a bílkoviny. Porcenta dej na panel hned vedle té
// mističky … Po rozkliknutí chci vidět, kolik z těch procent tvoří jednotlivé složky stravy“ a „co
// luštěniny, ryby, zvěřina, ovoce, med, čerstvé maso atd.?“ – každá potravina svůj řádek
describe('satiationRows – rozpis nasycení po složkách stravy', () => {
  it('řádky v pořadí obilí, luštěniny, čerstvé a uzené maso, ryby, zvěřina, mléko, sýr, vejce, ovoce, med, víno – nulové vynechá', () => {
    const rows = satiationRows({ satiation: 0.89, diet: diet(1) });
    expect(rows.map((r) => [r.key, r.icon, r.amount])).toEqual([
      ['grain', 'food', 50],
      ['legumes', 'legumes', 8],
      ['smokedMeat', 'meat', 10],
      ['fish', 'fish', 7],
      ['milk', 'milk', 6],
      ['cheese', 'cheese', 4],
      ['eggs', 'eggs', 4],
    ]);
    const all = satiationRows({
      satiation: 1,
      diet: {
        parts: {
          grain: 0.2,
          legumes: 0.1,
          freshMeat: 0.05,
          smokedMeat: 0.05,
          fish: 0.05,
          game: 0.05,
          milk: 0.05,
          cheese: 0.05,
          eggs: 0.1,
          fruit: 0.1,
          honey: 0.1,
          wine: 0.1,
        },
      },
    });
    expect(all.map((r) => r.key)).toEqual([
      'grain',
      'legumes',
      'freshMeat',
      'smokedMeat',
      'fish',
      'game',
      'milk',
      'cheese',
      'eggs',
      'fruit',
      'honey',
      'wine',
    ]);
    expect(all.map((r) => r.name)).toEqual([
      'Obilí',
      'Luštěniny',
      'Čerstvé maso',
      'Uzené maso',
      'Ryby',
      'Zvěřina',
      'Mléko',
      'Sýr',
      'Vejce',
      'Ovoce',
      'Med',
      'Víno',
    ]);
    expect(all.find((r) => r.key === 'freshMeat')?.icon).toBe('fresh-meat');
    expect(all.find((r) => r.key === 'game')?.icon).toBe('deer');
    expect(all.find((r) => r.key === 'honey')?.icon).toBe('honey');
    expect(all.find((r) => r.key === 'wine')?.icon).toBe('wine');
  });

  it('jen obilí – jeden řádek s celým nasycením', () => {
    const rows = satiationRows({
      satiation: 0.8043,
      diet: { parts: { ...NO_PARTS, grain: 0.8043 } },
    });
    expect(rows).toEqual([{ key: 'grain', icon: 'food', name: 'Obilí', amount: 80 }]);
  });

  it('zaokrouhlení nezkreslí součet – řádky dají procenta nasycení z lišty', () => {
    const third = 0.93 / 3;
    const rows = satiationRows({
      satiation: 0.93,
      diet: { parts: { ...NO_PARTS, grain: third, smokedMeat: third, cheese: third } },
    });
    expect(rows.map((r) => r.amount)).toEqual([31, 31, 31]);
    const uneven = satiationRows({
      satiation: 0.9,
      diet: {
        parts: { ...NO_PARTS, grain: 0.586, fish: 0.157, milk: 0.157 },
      },
    });
    expect(uneven.reduce((total, r) => total + r.amount, 0)).toBe(90);
    // složka, která po zaokrouhlení nedá ani bod, se nevypíše
    const tiny = satiationRows({
      satiation: 0.8,
      diet: { parts: { ...NO_PARTS, grain: 0.798, honey: 0.002 } },
    });
    expect(tiny.map((r) => [r.key, r.amount])).toEqual([['grain', 80]]);
  });
});

describe('LaborTooltip – vojvodova rodina', () => {
  it('řádek s ikonou dvorce: cvičí, při hladu na poli; bez rodiny jen název', () => {
    const train = renderToStaticMarkup(
      <LaborTooltip lord={{ training: 5, field: 0, household: 3 }} />,
    );
    expect(train).toContain('manor.png');
    expect(train).toContain('Vojvodova rodina: 5 cvičí');
    const field = renderToStaticMarkup(
      <LaborTooltip lord={{ training: 0, field: 5, household: 3 }} />,
    );
    expect(field).toContain('Vojvodova rodina: 5 na poli');
    expect(renderToStaticMarkup(<LaborTooltip lord={null} />)).not.toContain('village-labor-lord');
  });
});

describe('showsHay', () => {
  const pen = (built: boolean): VillageView['pens'][number] => ({
    id: 1,
    species: 'cattle',
    squares: 1,
    places: 45,
    animals: 0,
    herdPlaces: null,
    extension: null,
    built,
    progress: built ? 1 : 0.3,
    team: null,
    training: null,
    cows: 0,
    oxen: 0,
    condition: 1,
    abandoned: false,
    repair: null,
  });

  it('seno v liště, když ves má hotovou ohradu nebo seno v zásobě', () => {
    expect(showsHay({ hayKg: 0, pens: [] })).toBe(false);
    expect(showsHay({ hayKg: 0, pens: [pen(false)] })).toBe(false);
    expect(showsHay({ hayKg: 0, pens: [pen(true)] })).toBe(true);
    expect(showsHay({ hayKg: 1500, pens: [] })).toBe(true);
  });
});

describe('snopy v liště (production-chains.md – Humno)', () => {
  it('popisek: nevymláceno (i bez humna se mlátí nouzově)', () => {
    expect(sheavesName()).toBe('Snopy – nevymláceno (kg zrna)');
  });
});

describe('Pole uživí (fields.md – Co hráč vidí)', () => {
  const field = (people: number, capacity: number): VillageView =>
    ({
      people: { children: 0, adults: people, elders: 0 },
      fieldCapacity: { people: capacity, rotationHa: 47.9, fertility: 52, soil: 0.77 },
    }) as VillageView;

  it('lidí je víc, než pole uživí: červeně', () => {
    expect(fieldCapacityShort(field(31, 21.9))).toBe(true);
    const html = renderToStaticMarkup(<FieldCapacityTooltip view={field(31, 21.9)} />);
    expect(html).toContain('Pole uživí ≈ 22 lidí');
    expect(html).toMatch(/data-testid="field-capacity-people"[^>]*text-red-400/);
    expect(html).toContain('people.png');
    expect(html).toContain('47,9 ha');
    expect(html).toMatch(/data-testid="field-capacity-soil"[^>]*>.*fields\.png.*77 %/);
  });

  it('pole stačí: bez červené', () => {
    expect(fieldCapacityShort(field(20, 21.9))).toBe(false);
    expect(fieldCapacityShort(field(22, 21.9))).toBe(false);
    const html = renderToStaticMarkup(<FieldCapacityTooltip view={field(20, 21.9)} />);
    expect(html).not.toContain('text-red-400');
  });

  it('bez pole nic nehlásí', () => {
    expect(
      fieldCapacityShort({ people: { children: 1, adults: 2, elders: 0 }, fieldCapacity: null }),
    ).toBe(false);
  });
});

describe('Lidé a kolik jich pole uživí v jedné ikoně (Martin 24. 10. 2026)', () => {
  const people = { children: 5, adults: 24, elders: 2 };

  it('popisek „lidí / ≈ N“, bez polí jen počet lidí', () => {
    expect(
      peopleLabel({
        people,
        fieldCapacity: { people: 21.9, rotationHa: 1, fertility: 50, soil: 1 },
      }),
    ).toBe('31 / ≈ 22');
    expect(peopleLabel({ people, fieldCapacity: null })).toBe('31');
  });

  it('lišta má jednu ikonu lidí a mince, nemá rozlohu polí, uhlí, keramiku, nářadí, vozy, maso ani sýr', () => {
    const view = {
      id: 1,
      name: 'Ves',
      villages: [],
      people,
      fieldCapacity: { people: 21.9, rotationHa: 47.9, fertility: 52, soil: 1 },
      fields: [{ id: 1, areaM2: 50000, crops: {} }],
      orchards: [],
      pens: [],
      storesKg: 10,
      livestock: { herds: { sheep: 0, goat: 0, pig: 0, cow: 0 }, oxen: 0 },
      legumesKg: 0,
      meatKg: 0,
      cheeseKg: 40,
      milkLPerDay: 3,
      coins: 17,
      applesKg: 0,
      wineL: 0,
      vineyards: [],
      hayKg: 0,
      woodLogs: 0,
      commonLaborPerDay: 1,
      lord: null,
      satiation: 0.89,
      diet: diet(1),
      happiness: {
        value: 50,
        target: 50,
        laborFactor: 1,
        parts: { base: 50, clamp: 0 },
      },
      steward: { on: false, built: [] },
      crafts: {
        present: true,
        stocks: { charcoalKg: 7, potteryKg: 8, woodToolsKg: 9, ironBarsKg: 3 },
        coverage: { tools: 0, pottery: 0 },
        carts: [{ id: 1, kind: 'two-wheel', condition: 1, away: false }],
      },
    } as unknown as VillageView;
    const html = renderToStaticMarkup(
      <TopBar
        view={view}
        world={{ startMs: 0, endMs: 1e12 }}
        initialNowMs={1}
        menuOpen={false}
        onToggleMenu={() => {}}
        onRename={async () => null}
        devTime={null}
      />,
    );
    expect(html).toContain('data-testid="village-people"');
    expect(html.replace(/<[^>]+>/g, '')).toContain('31 / ≈ 22');
    for (const id of [
      'village-fields',
      'village-field-capacity',
      'village-charcoal',
      'village-pottery',
      'village-wood-tools',
      'village-carts',
      'village-meat',
      'village-cheese',
    ]) {
      expect(html).not.toContain(`data-testid="${id}"`);
    }
    // mince – Martin 5. 12. 2026: „časem se z nich stane nejdůležitější artikl“
    expect(html).toMatch(/data-testid="village-coins"[^>]*>17</);
    expect(html).toContain('data-testid="village-iron-bars"');
    // nasycení: procenta vedle mističky, popisek jen „Nasycení“ (Martin 6. 12. 2026), klik rozpis
    expect(html).toMatch(/data-testid="village-satiation-value"[^>]*>89 %</);
    expect(html).toContain('data-testid="village-satiation-value-toggle"');
    expect(html).toContain('aria-label="Nasycení"');
    const text = html.replace(/<[^>]+>/g, ' ');
    expect(text).not.toMatch(/energie|bílkoviny/);
  });
});

// Popisek štěstí (christianity.md – Štěstí): podíl křesťanů a nespokojenost pohanů jen nad nulou.
describe('HappinessTooltip – víra', () => {
  it('pohanská ves – jen „Štěstí“', () => {
    const html = renderToStaticMarkup(<HappinessTooltip happiness={{}} />);
    expect(html).toContain('Štěstí');
    expect(html).not.toContain('happiness-christians');
    expect(html).not.toContain('happiness-desecration');
  });

  it('křesťané v procentech a nespokojenost pohanů se zničenými místy', () => {
    const html = renderToStaticMarkup(
      <HappinessTooltip happiness={{ christianShare: 0.25, desecration: 15 }} />,
    );
    expect(html).toMatch(/data-testid="happiness-christians"[^>]*>.*Křesťané 25 %/);
    expect(html).toContain('src="/icons/house/faith-cross.png"');
    expect(html).toMatch(/data-testid="happiness-desecration"[^>]*>.*−15/);
  });
});

describe('Lidé podle míst k bydlení (D80, Martin 15. 11. 2026)', () => {
  const view = (people: number, places: number, field?: number): VillageView =>
    ({
      people: { children: 0, adults: people, elders: 0 },
      housingPlaces: places,
      fieldCapacity: field ? { people: field, rotationHa: 1, fertility: 50, soil: 1 } : null,
    }) as VillageView;
  const count = (v: VillageView): string => renderToStaticMarkup(<PeopleCount view={v} />);

  it('volné místo: bez barvy', () => {
    expect(housingState(view(30, 32))).toBe('ok');
    expect(count(view(30, 32))).not.toMatch(/text-(amber|red)/);
  });

  it('plno: žlutooranžově', () => {
    expect(housingState(view(32, 32))).toBe('full');
    expect(count(view(32, 32))).toMatch(/data-testid="people-count"[^>]*text-amber-300/);
  });

  it('přeplněno: červeně', () => {
    expect(housingState(view(33, 32))).toBe('over');
    expect(count(view(33, 32))).toMatch(/data-testid="people-count"[^>]*text-red-400/);
  });

  it('pole zvlášť: červená část polí nebarví číslo lidí', () => {
    const html = count(view(20, 32, 10));
    expect(html).toMatch(/<span class="text-red-400">\s*\/ ≈ 10<\/span>|text-red-400">[^<]*≈ 10/);
    expect(html).not.toMatch(/people-count"[^>]*text-red-400/);
  });

  it('tooltip: řádek Bydlení', () => {
    const html = renderToStaticMarkup(<PeopleTooltip view={view(31, 32)} />);
    expect(html).toContain('Bydlení 31 / 32 míst');
  });
});

describe('víno v liště a v popiscích (wine.md – Co hráč vidí)', () => {
  const wineView = (over: Partial<VillageView>): VillageView =>
    ({ wineL: 0, vineyards: [], ...over }) as VillageView;

  it('ikona vína je jen u vsi s vínem, vinicí nebo chybějícím vínem na přijímání', () => {
    expect(showsWine(wineView({}))).toBe(false);
    expect(showsWine(wineView({ wineL: 40 }))).toBe(true);
    expect(showsWine(wineView({ vineyards: [{}] as VillageView['vineyards'] }))).toBe(true);
    expect(
      showsWine(
        wineView({
          wine: { stockL: 0, drunkL: 0, communionL: 0, communionMissing: true },
        }),
      ),
    ).toBe(true);
  });

  it('popisek: zásoba v litrech, pití a přijímání jen ikonami s čísly', () => {
    const html = renderToStaticMarkup(
      <WineTooltip
        view={{
          wineL: 300,
          wine: { stockL: 300, drunkL: 12.4, communionL: 0.6, communionMissing: false },
        }}
      />,
    );
    expect(html).toContain('Víno (l)');
    expect(html).toMatch(/data-testid="wine-drunk".*wine\.png.*12 l\/den/);
    expect(html).toMatch(/data-testid="wine-communion".*1 l\/den/);
    expect(html).not.toContain('text-red-400');
  });

  it('chybějící víno na přijímání se ukáže červeně', () => {
    const html = renderToStaticMarkup(
      <WineTooltip
        view={{ wineL: 0, wine: { stockL: 0, drunkL: 0, communionL: 0, communionMissing: true } }}
      />,
    );
    expect(html).toMatch(/data-testid="wine-communion"[^>]*text-red-400/);
  });

  it('rozpis nasycení má víno, jen když ho ves pila', () => {
    const base = { satiation: 0.89, diet: diet(1) };
    expect(satiationRows(base).map((r) => r.key)).not.toContain('wine');
    const withWine = {
      satiation: 0.93,
      diet: { parts: { ...base.diet.parts, wine: 0.04 } },
    };
    expect(satiationRows(withWine).find((r) => r.key === 'wine')?.amount).toBe(4);
  });
});

describe('TopBar – kniha (web-ui.md – Kniha)', () => {
  const bar = (book: Parameters<typeof TopBar>[0]['book']): string =>
    renderToStaticMarkup(
      <TopBar
        view={null}
        world={{ startMs: 0, endMs: 1e12 }}
        initialNowMs={1}
        menuOpen={false}
        onToggleMenu={() => {}}
        onRename={async () => null}
        devTime={null}
        book={book}
      />,
    );

  it('jedna ikona knihy místo Kroniky, Světa a Upozornění', () => {
    const html = bar({ open: false, unread: 0, waiting: 0, onToggle: () => {} });
    expect(html).toContain('data-testid="book-toggle"');
    expect(html).toContain('/icons/resources/chronicle.png');
    expect(html).toContain('Kniha');
    expect(html).not.toContain('/icons/resources/world.png');
    expect(html).not.toContain('/icons/resources/bell.png');
    expect(html).not.toMatch(/chronicle-toggle|world-toggle|notices-toggle/);
    expect(html).not.toContain('notices-unread');
    // prapor rodu v liště už není – Rod a vazalové je záložka knihy (Martin 9. 12. 2026)
    expect(html).not.toContain('house-toggle');
    expect(html).not.toContain('/icons/house/banner.png');
    expect(html).not.toContain('house-waiting');
  });

  it('u knihy pečeť s počtem čekajících věcí rodu, jen když něco čeká', () => {
    const html = bar({ open: false, unread: 0, waiting: 2, onToggle: () => {} });
    expect(html).toMatch(/data-testid="house-waiting"/);
    expect(html).toContain('/icons/house/seal.png');
    expect(html).toMatch(/tabular-nums">2</);
  });

  it('u knihy číslo nepřečtených upozornění', () => {
    const html = bar({ open: false, unread: 3, waiting: 0, onToggle: () => {} });
    expect(html).toMatch(/data-testid="notices-unread"[^>]*>3</);
  });

  it('bez knihy (před vstupem do hry) ikona chybí', () => {
    expect(bar(null)).not.toContain('book-toggle');
  });
});
