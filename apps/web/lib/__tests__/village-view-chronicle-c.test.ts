// Kronika – dávka C (Martin 15. 11. 2026): obnova sadu jedním zápisem, cesty k sousedům, úmrtí
// a návraty z tažení kronikářsky.
import { describe, expect, it } from 'vitest';
import {
  dayIndexOf,
  legacyNeighbourName,
  type ChronicleEvent,
  type ChronicleRoadEnd,
  type TradeGoods,
} from '@bohemia/game';
import { chroniclePage } from '../chronicle-view';
import { chronicleText, orchardRenewalText, roadBetween } from '../village-view-chronicle';
import { fromVillage, withVillagersOf } from '../village-name-cases';

const DAY = 100;
const SEED = 7;

type Death = Extract<ChronicleEvent, { kind: 'death' }>;
const death = (fields: Partial<Death>): ChronicleEvent => ({
  day: DAY,
  kind: 'death',
  group: 'adult',
  ...fields,
});

describe('kronika – jména všech lidí (population.md – Jména)', () => {
  it('žena jménem za postavením; dítě jménem při narození', () => {
    const wife = { title: 'smith', kin: 'wife', female: true } as const;
    expect(
      chronicleText(death({ age: 41, estate: wife, cause: 'hunger', name: 'Ludmila' }), 'Ves'),
    ).toBe('Ve věku 41 let zemřela hlady kovářka Ludmila.');
    expect(
      chronicleText(
        death({
          group: 'child',
          age: 12,
          estate: { title: 'farmer', kin: 'child', female: true, headName: 'Bořivoj' },
          name: 'Mlada',
        }),
        'Ves',
      ),
    ).toBe('Ve věku 12 let zemřela na nemoc dcera sedláka Bořivoje Mlada.');
    expect(chronicleText({ day: DAY, kind: 'birth', name: 'Radim' }, 'Ves')).toBe(
      'Narodil se Radim.',
    );
    expect(chronicleText({ day: DAY, kind: 'birth', name: 'Ludmila', female: true }, 'Ves')).toBe(
      'Narodila se Ludmila.',
    );
    // syn vojvody, který čeká na jméno, a starší zápisy
    expect(chronicleText({ day: DAY, kind: 'birth' }, 'Ves')).toBe('Narodilo se dítě.');
  });
});

describe('kronika – úmrtí kronikářsky', () => {
  it('věk, postavení a jméno; příčina jen když nebyla stáří', () => {
    const farmer = { title: 'farmer', kin: 'head' } as const;
    expect(
      chronicleText(death({ group: 'elder', age: 64, estate: farmer, name: 'Bořivoj' }), 'Ves'),
    ).toBe('Ve věku 64 let zemřel sedlák Bořivoj.');
    expect(chronicleText(death({ age: 30, estate: farmer }), 'Ves')).toBe(
      'Ve věku 30 let zemřel na nemoc sedlák.',
    );
    expect(
      chronicleText(
        death({ age: 41, estate: { title: 'smith', kin: 'wife', female: true }, cause: 'hunger' }),
        'Ves',
      ),
    ).toBe('Ve věku 41 let zemřela hlady kovářka.');
    expect(
      chronicleText(
        death({ age: 50, estate: { title: 'voivode', kin: 'wife', female: true } }),
        'Ves',
      ),
    ).toBe('Ve věku 50 let zemřela na nemoc vojvodova žena.');
  });

  it('děti a příbuzní hlavy domu', () => {
    expect(
      chronicleText(
        death({
          group: 'child',
          age: 12,

          estate: { title: 'farmer', kin: 'child', headName: 'Bořivoj' },
          name: 'Radim',
        }),
        'Ves',
      ),
    ).toBe('Ve věku 12 let zemřel na nemoc syn sedláka Bořivoje Radim.');
    expect(
      chronicleText(
        death({ group: 'child', age: 0, estate: { title: 'potter', kin: 'child', female: true } }),
        'Ves',
      ),
    ).toBe('V prvním roce života zemřela na nemoc dcera hrnčíře.');
    expect(
      chronicleText(
        death({ group: 'child', age: 1, estate: { title: 'farmer', kin: 'other' } }),
        'Ves',
      ),
    ).toBe('Ve věku 1 roku zemřel na nemoc chlapec.');
    expect(
      chronicleText(
        death({
          group: 'elder',
          age: 70,
          estate: { title: 'voivode', kin: 'parent', headName: 'Kojata', female: true },
        }),
        'Ves',
      ),
    ).toBe('Ve věku 70 let zemřela matka vojvody Kojaty.');
  });

  it('boj, šelma a lov', () => {
    const son = { title: 'voivode', kin: 'child', headName: 'Bořivoj' } as const;
    expect(
      chronicleText(death({ age: 19, estate: son, name: 'Ctibor', cause: 'war' }), 'Ves'),
    ).toBe('Ve věku 19 let padl v boji syn vojvody Bořivoje Ctibor.');
    expect(
      chronicleText(
        death({
          age: 33,

          estate: { title: 'voivode', kin: 'head' },
          name: 'Bořivoj',
          cause: 'beast',
          by: 'wolves',
        }),
        'Ves',
      ),
    ).toBe('Ve věku 33 let zahynul na cestě vojvoda Bořivoj – zabili ho vlci.');
    expect(
      chronicleText(
        death({ age: 25, estate: son, name: 'Radim', cause: 'hunt', prey: 'bear' }),
        'Ves',
      ),
    ).toBe('Ve věku 25 let zahynul na lovu medvěda syn vojvody Bořivoje Radim.');
    // nový lov (hunting.md – Pravidla 6): bachyně, vlk; jelen a laň jen šípem druhého lovce
    expect(
      chronicleText(death({ age: 25, name: 'Radim', cause: 'hunt', prey: 'sow' }), 'Ves'),
    ).toContain('zahynul na lovu bachyně');
    expect(
      chronicleText(death({ age: 25, name: 'Radim', cause: 'hunt', prey: 'stag' }), 'Ves'),
    ).toContain('zahynul na lovu jelena');
    expect(
      chronicleText({ day: DAY, kind: 'hunt-injury', prey: 'wolf', name: 'Radim' }, 'Ves'),
    ).toBe('Radim byl zraněn na lovu vlka – 60 dní nepracuje.');
    expect(chronicleText({ day: DAY, kind: 'hunt-injury', prey: 'hind' }, 'Ves')).toBe(
      'Lovec byl zraněn na lovu laně – 60 dní nepracuje.',
    );
  });

  it('starší zápisy bez postavení a bez věku', () => {
    expect(chronicleText(death({ age: 30 }), 'Ves')).toBe(
      'Ve věku 30 let zemřel na nemoc jeden z dospělých.',
    );
    expect(chronicleText(death({ group: 'child', age: 3, cause: 'flood' }), 'Ves')).toBe(
      'Ve věku 3 let utonulo při povodni dítě.',
    );
    expect(chronicleText(death({ group: 'elder' }), 'Ves')).toBe('Jeden ze starších zemřel.');
    expect(chronicleText(death({ cause: 'beast', by: 'bear', name: 'Bořivoj' }), 'Ves')).toBe(
      'Bořivoj zahynul na cestě – zabil ho medvěd.',
    );
  });
});

describe('kronika – návrat z tažení', () => {
  const back = (
    who: Extract<ChronicleEvent, { kind: 'people-back' }>['who'],
    deserted = false,
  ): ChronicleEvent => ({
    day: DAY,
    kind: 'people-back',
    away: 'campaign',
    people: who?.length ?? 2,
    ...(who ? { who } : {}),
    ...(deserted ? { deserted: true as const } : {}),
  });
  const farmer = { estate: { title: 'farmer', kin: 'head' } } as const;

  it('jménem a postavením, víc lidí výčtem, nad 3 „a další“', () => {
    expect(chronicleText(back([{ ...farmer, name: 'Bořivoj' }]), 'Ves')).toBe(
      'Z tažení se vrátil sedlák Bořivoj.',
    );
    expect(
      chronicleText(
        back([
          { ...farmer, name: 'Bořivoj' },
          { estate: { title: 'smith', kin: 'head' }, name: 'Radim' },
        ]),
        'Ves',
      ),
    ).toBe('Z tažení se vrátili sedlák Bořivoj a kovář Radim.');
    expect(
      chronicleText(
        back([
          { estate: { title: 'voivode', kin: 'head' }, name: 'Bořivoj' },
          {
            estate: { title: 'voivode', kin: 'child', headName: 'Bořivoj' },
            name: 'Radim',
          },
          { estate: { title: 'smith', kin: 'head' } },
          { estate: { title: 'farmer', kin: 'child' } },
          farmer,
          farmer,
          { estate: { title: 'potter', kin: 'head' } },
        ]),
        'Ves',
      ),
    ).toBe('Z tažení se vrátili vojvoda Bořivoj, syn vojvody Bořivoje Radim, kovář a další 4.');
  });

  it('stejní sedláci číslem, dezertér, starší zápis počtem', () => {
    expect(chronicleText(back([farmer, farmer]), 'Ves')).toBe('Z tažení se vrátili 2 sedláci.');
    expect(chronicleText(back([farmer, farmer, farmer, farmer, farmer]), 'Ves')).toBe(
      'Z tažení se vrátilo 5 sedláků.',
    );
    expect(chronicleText(back([{ ...farmer, name: 'Bořivoj' }], true), 'Ves')).toBe(
      'Z tažení utekl domů sedlák Bořivoj.',
    );
    expect(chronicleText(back(undefined), 'Ves')).toBe('Z tažení se vrátili 2 lidé.');
  });
});

describe('kronika – sad a cesty k sousedům', () => {
  it('obnova sadu – stromy všech čtverců dne jedním zápisem', () => {
    expect(orchardRenewalText('Vlkov', 1)).toBe(
      'Vlkovští vysadili 4 stromy, aby obnovili starý sad.',
    );
    const renewal = (orchardId: number): ChronicleEvent => ({
      day: DAY,
      kind: 'orchard-renewal-started',
      orchardId,
      squares: 1,
    });
    const page = chroniclePage([renewal(1), renewal(2), renewal(2)], 'Vlkov', { before: null });
    expect(page.years[0]!.entries.map((e) => e.text)).toEqual([
      'Vlkovští vysadili 12 stromů, aby obnovili staré sady.',
    ]);
  });

  it('kraj mapy – cesta vede k okraji mapy, smyšlený soused už není', () => {
    const junction: ChronicleRoadEnd = { kind: 'junction', shape: 'y' };
    const south: ChronicleRoadEnd = { kind: 'edge', direction: 'S' };
    const north: ChronicleRoadEnd = { kind: 'edge', direction: 'N' };
    expect(roadBetween([junction, south])).toBe('mezi rozcestím a jižním krajem mapy');
    expect(roadBetween([north, south])).toBe('mezi severním krajem mapy a jižním krajem mapy');
    expect(
      chronicleText(
        { day: DAY, kind: 'road-formed', roadId: 1, years: 12, ends: [junction, south] },
        'Ves',
        SEED,
      ),
    ).toBe('Po 12 letech chůze lidé vyšlapali cestu mezi rozcestím a jižním krajem mapy.');
  });

  it('staré zápisy o sousedech zůstávají se jménem dřívějšího souseda; stezka už obchod neslibuje', () => {
    const name = (d: 'N' | 'NE'): string => legacyNeighbourName(SEED, d);
    expect(
      chronicleText(
        { day: DAY, kind: 'horses-shod', horses: 2, own: false, direction: 'N' },
        'Ves',
        SEED,
      ),
    ).toBe(`Kovář ${fromVillage(name('N'))} okul koně.`);
    expect(
      chronicleText(
        {
          day: DAY,
          kind: 'crafts-bought',
          direction: 'NE',
          get: { toolsKg: 9 },
          pay: { grainKg: 100 },
        },
        'Libice',
        SEED,
      ),
    ).toBe(`Libičtí směnili 100 kg obilí za 9 kg nástrojů ${withVillagersOf(name('NE'))}.`);
    expect(
      chronicleText({ day: DAY, kind: 'trade-returned', direction: 'N', get: { grain: 5 } }, 'X'),
    ).toBe('Nosiči se vrátili ze severu – přinesli 5 kg obilí.');
    expect(chronicleText({ day: DAY, kind: 'bride-from-outside', dwellingId: 1 }, 'X', SEED)).toBe(
      'Muž si přivedl nevěstu ze sousední vsi.',
    );
    expect(chronicleText({ day: DAY, kind: 'groom-from-outside', dwellingId: 1 }, 'X', SEED)).toBe(
      'K ženě se přiženil muž ze sousední vsi.',
    );
    expect(
      chronicleText(
        { day: DAY, kind: 'groom-from-outside', dwellingId: 1, widow: true },
        'X',
        SEED,
      ),
    ).toBe('K vdově se přiženil muž ze sousední vsi.');
    expect(chronicleText({ day: DAY, kind: 'married-away', dwellingId: 1 }, 'X', SEED)).toBe(
      'Dcera se vdala do sousední vsi.',
    );
    expect(
      chronicleText(
        { day: DAY, kind: 'newcomer', direction: 'S', group: 'family', people: 4, dwellingId: 1 },
        'X',
        SEED,
      ),
    ).toBe('Z jihu přišla rodina – 4 lidé.');
    expect(
      chronicleText(
        { day: DAY, kind: 'newcomer', direction: 'N', group: 'man', people: 1, dwellingId: 1 },
        'X',
        SEED,
      ),
    ).toBe('Ze severu přišel svobodný muž.');
    // vrátili se prodaní lidé – ves kupce zanikla (markets.md – Rozhodnutí plánu 3, bod 13)
    const back = { day: DAY, kind: 'newcomer', direction: 'W', people: 4, dwellingId: 1 } as const;
    expect(chronicleText({ ...back, group: 'family', returned: true } as const, 'X', SEED)).toBe(
      'Ze západu se vrátila prodaná rodina – 4 lidé.',
    );
    expect(
      chronicleText({ ...back, group: 'woman', people: 1, returned: true } as const, 'X', SEED),
    ).toBe('Ze západu se vrátila prodaná žena.');
    expect(
      chronicleText({ day: DAY, kind: 'trail-built', trailId: 1, direction: 'N' }, 'X', SEED),
    ).toBe('Zemská stezka na sever je dostavěná.');
  });
});

describe('kronika – trh ve vsi (markets.md – Pravidla 3)', () => {
  it('příjezd výpravy se zbožím i jen na pivo; tržní den', () => {
    expect(
      chronicleText(
        {
          day: DAY,
          kind: 'market-arrived',
          villageName: 'Vlkov',
          goods: { grain: 600, mares: 1 },
        },
        'X',
      ),
    ).toBe('Na trh přišla výprava ze vsi Vlkov – 600 kg obilí, 1 ks klisen.');
    expect(
      chronicleText({ day: DAY, kind: 'market-arrived', villageName: 'Vlkov', goods: {} }, 'X'),
    ).toBe('Na trh přišla výprava ze vsi Vlkov.');
    expect(
      chronicleText(
        { day: DAY, kind: 'market-held', sold: { cows: 1 }, bought: { grain: 599.9999999 } },
        'X',
      ),
    ).toBe('Na trhu ves prodala 1 ks krav a koupila 600 kg obilí.');
  });
});

describe('kronika – výprava na trh (markets.md – Pravidla 2 a 3)', () => {
  const returnDay = dayIndexOf({ year: 601, month: 6, day: 17 });
  const departed = (give: TradeGoods, wants: TradeGoods): string =>
    chronicleText(
      { day: DAY, kind: 'market-departed', villageName: 'Lhota', give, wants, returnDay },
      'X',
    );
  const returned = (
    fields: Partial<Extract<ChronicleEvent, { kind: 'market-returned' }>>,
  ): string =>
    chronicleText(
      {
        day: DAY,
        kind: 'market-returned',
        villageName: 'Lhota',
        sold: {},
        bought: {},
        unsold: {},
        ...fields,
      },
      'X',
    );

  it('odchod – co veze a shání, prázdná část se vynechá; den návratu', () => {
    expect(departed({ grain: 600 }, { cows: 1 })).toBe(
      'Výprava vyrazila na trh do vsi Lhota – veze 600 kg obilí, shání 1 ks krav; doma bude 17. června 601.',
    );
    expect(departed({ grain: 600 }, {})).toBe(
      'Výprava vyrazila na trh do vsi Lhota – veze 600 kg obilí; doma bude 17. června 601.',
    );
    expect(departed({}, { cows: 1 })).toBe(
      'Výprava vyrazila na trh do vsi Lhota – shání 1 ks krav; doma bude 17. června 601.',
    );
    expect(departed({}, {})).toBe(
      'Výprava vyrazila na trh do vsi Lhota; doma bude 17. června 601.',
    );
  });

  it('návrat – co prodala a koupila, nic nevyměnila, ze zaniklé vsi se vším', () => {
    expect(returned({ sold: { grain: 600 }, bought: { cows: 1 } })).toBe(
      'Výprava se vrátila z trhu ve vsi Lhota – prodala 600 kg obilí, koupila 1 ks krav.',
    );
    expect(returned({ unsold: { grain: 600 } })).toBe(
      'Výprava se vrátila z trhu ve vsi Lhota – nic nevyměnila.',
    );
    expect(returned({ unsold: { grain: 600 }, returned: true })).toBe(
      'Výprava se vrátila ze vsi Lhota se vším, co vezla – ves už nestojí.',
    );
    // ves zanikla až po obchodu – výprava vezla zpět jen zbytek
    expect(returned({ sold: { grain: 600 }, bought: { cows: 1 }, returned: true })).toBe(
      'Výprava se vrátila ze vsi Lhota – prodala 600 kg obilí, koupila 1 ks krav; ves už nestojí.',
    );
    // záznam výpravy chyběl – jméno vsi neznámé
    expect(returned({ villageName: '', sold: { grain: 600 }, bought: { cows: 1 } })).toBe(
      'Výprava se vrátila z trhu – prodala 600 kg obilí, koupila 1 ks krav.',
    );
    expect(returned({ villageName: '', returned: true })).toBe(
      'Výprava se vrátila se vším, co vezla – ves už nestojí.',
    );
    // hostitel měl zavřeno (disasters.md – Mor, Zavřená ves)
    expect(returned({ unsold: { grain: 600 }, closed: true })).toBe(
      'Výprava se vrátila ze vsi Lhota se vším, co vezla – ves byla zavřená.',
    );
    expect(returned({ villageName: '', closed: true })).toBe(
      'Výprava se vrátila se vším, co vezla – ves byla zavřená.',
    );
    // otočená na rozkaz – tlačítko Domů (trade.md – Návrat výpravy)
    expect(returned({ unsold: { grain: 300 }, turned: true })).toBe(
      'Výprava na cestě do vsi Lhota se na rozkaz vrátila se vším, co nesla.',
    );
    expect(returned({ villageName: '', turned: true })).toBe(
      'Výprava se na rozkaz vrátila se vším, co nesla.',
    );
    // kovář a partner na žádost jiné vsi (Martin 7. 12. 2026: „Ano, mají“)
    expect(returned({ unsold: { ironBars: 2 }, turned: true, by: 'smith' })).toBe(
      'Kovář na cestě do vsi Lhota se na rozkaz vrátil – koně neokoval.',
    );
    expect(returned({ turned: true, by: 'kin' })).toBe(
      'Výprava na svatbu do vsi Lhota se na rozkaz vrátila – svatba nebude.',
    );
    expect(returned({ villageName: '', turned: true, by: 'kin' })).toBe(
      'Výprava na svatbu se na rozkaz vrátila – svatba nebude.',
    );
  });

  it('kovář nebo partner, o kterého ves žádala, se otočil domů', () => {
    const turned = (fields: Partial<Extract<ChronicleEvent, { kind: 'trip-turned' }>>): string =>
      chronicleText(
        {
          day: DAY,
          kind: 'trip-turned',
          by: 'smith',
          villageName: 'Lhota',
          villageId: 'l',
          ...fields,
        },
        'Ves',
      );
    expect(turned({})).toBe('Kovář ze vsi Lhota se na cestě vrátil domů – koně neokuje.');
    expect(turned({ by: 'kin', groom: true })).toBe(
      'Ženich ze vsi Lhota se na cestě vrátil domů – svatba nebude.',
    );
    expect(turned({ by: 'kin' })).toBe(
      'Nevěsta ze vsi Lhota se na cestě vrátila domů – svatba nebude.',
    );
    expect(turned({ villageName: '' })).toBe(
      'Kovář ze sousední vsi se na cestě vrátil domů – koně neokuje.',
    );
  });
});
