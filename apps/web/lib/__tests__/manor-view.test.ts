import { describe, expect, it } from 'vitest';
import {
  dayIndexOf,
  foundVillage,
  generateLandscape,
  nextMerchantVisit,
  type MerchantStop,
  legacyNeighbourName,
  type Person,
  type VillageState,
  MASON_CRAFTS,
  STONE_MANOR_NO_LODGE,
  stoneManorCost,
  stoneManorRoofCost,
  NOT_YET_KNOWN,
} from '@bohemia/game';
import { sceneExpeditions } from '../caravan-view';
import { burntManorView, manorFamily, manorView } from '../manor-view';
import { buildVillageView } from '../village-view';

// Dvorec vojvody a karavany ve scéně (trade.md) – panel obchodu se sousedy zmizel (markets.md).

const DAY = dayIndexOf({ year: 600, month: 5, day: 1 });
const YEAR = 365.25;

const person = (
  id: number,
  age: number,
  sex: Person['sex'],
  extra: Partial<Person> = {},
): Person => ({
  id,
  bornDay: DAY - Math.ceil((age + 0.5) * YEAR),
  dwellingId: 900,
  sex,
  ...extra,
});

/** Ves s hotovou stezkou na jih a přeplněnou polozemnicí (rodiče, dědic, mladší syn, dcera). */
function village(): VillageState {
  const s = foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
  const site = s.constructions.find((c) => c.kind === 'dwelling' && c.dwellingId !== null)!;
  s.constructions = s.constructions.filter((c) => c !== site);
  s.dwellings.push(
    {
      id: site.dwellingId!,
      type: 'zemnice',
      builtDay: DAY,
      condition: 1,
      position: site.position!,
    },
    {
      id: 900,
      type: 'polozemnice',
      builtDay: DAY,
      condition: 1,
      position: { x: 30, z: 0, rotation: 0 },
    },
  );
  s.manorId = site.dwellingId!;
  s.people.push(
    person(500, 50, 'male', { spouseId: 501 }),
    person(501, 41, 'female', { spouseId: 500 }),
    person(502, 24, 'male', { spouseId: 503, motherId: 501, fatherId: 500 }),
    person(503, 22, 'female', { spouseId: 502 }),
    person(504, 21, 'male', { spouseId: 505, motherId: 501, fatherId: 500 }),
    person(505, 20, 'female', { spouseId: 504 }),
    person(506, 1, 'male', { motherId: 505, fatherId: 504 }),
    person(507, 18, 'female', { motherId: 501, fatherId: 500 }),
    person(508, 12, 'male', { motherId: 501, fatherId: 500 }),
  );
  s.trails = [
    { id: 1, direction: 'S', pieces: [], lengthM: 500, startedDay: DAY - 100, builtDay: DAY - 1 },
  ];
  s.trade = {
    expeditions: [],
    nextId: 1,
  };
  return s;
}

describe('výprava pro karavanu ve scéně (trade.md – Ve scéně)', () => {
  it('kdo jde tam a zpátky a okna cesty na domovské mapě', () => {
    const s = village();
    s.lastDay = DAY;
    s.trade!.expeditions = [
      {
        id: 4,
        direction: 'S',
        trailId: 1,
        startedDay: DAY - 2,
        give: { meat: 100 },
        get: {},
        porters: 6,
        days: 5,
        cost: 30,
        done: 12,
        givePeople: {
          families: 0,
          men: 1,
          women: 0,
          people: 1,
          members: [{ sex: 'male', bornDay: DAY - Math.ceil(20.5 * YEAR), group: 'man' }],
        },
        getPeople: { families: [1], men: 0, women: 1 },
      },
    ];
    s.labor = {
      day: DAY,
      shares: [{ activity: 'trade', target: { kind: 'trail', id: 1 }, manDays: 3 }],
    };
    const [e] = sceneExpeditions(s);
    expect(e).toMatchObject({
      id: 4,
      trailId: 1,
      porters: 6,
      carriesOut: true,
      carriesBack: false,
    });
    // výprava uložená dřív (bez homeMilli) – okna z dnešní stezky, nejvýš polovina cesty
    expect(e!.out.fromMilli).toBe((DAY - 2) * 1000);
    expect(e!.back.toMilli).toBe((DAY + 3) * 1000);
    expect(e!.out.toMilli).toBeLessThanOrEqual(e!.back.fromMilli);
    expect(e!.leaving).toEqual([{ sex: 'male', age: 20 }]);
    // rodina se třemi lidmi a svobodná žena – pohlaví a věk jako při příchodu (newcomerProfiles)
    expect(e!.coming).toHaveLength(4);
    expect(e!.coming.map((p) => p.sex).slice(0, 2)).toEqual(['male', 'female']);
    expect(e!.coming[3]!.sex).toBe('female');
    // výprava ze starší vsi jde k dřívějšímu sousedovi – jméno jako dřív (legacyNeighbourName)
    expect(e!.trip).toEqual({ kind: 'trade', to: legacyNeighbourName(s.seed, 'S') });
    // okna jdou podle kalendáře, ne podle práce dne
    s.labor = { day: DAY, shares: [] };
    expect(sceneExpeditions(s)[0]!.out).toEqual(e!.out);
  });
});

describe('zásilka do vsi jiného hráče ve scéně (vassalage.md – Doprava a cílová ves)', () => {
  it('karavana jde po čáře ke kraji mapy ve směru první mapy cesty, bez stezky a jména souseda', () => {
    const s = village();
    s.lastDay = DAY;
    s.trade!.expeditions = [
      {
        id: 7,
        kind: 'shipment',
        destination: { cells: 3, firstStep: 'E' },
        direction: 'E',
        trailId: -1,
        startedDay: DAY - 1,
        give: { grain: 500, cows: 2 },
        get: {},
        porters: 20,
        days: 12,
        cost: 240,
        done: 60,
      },
    ];
    s.labor = { day: DAY, shares: [] };
    const [e] = sceneExpeditions(s);
    expect(e).toMatchObject({ id: 7, trailId: null, carriesOut: true, carriesBack: false });
    expect(e!.line).toHaveLength(2);
    // čára míří na východ: kraj mapy je napravo od vsi
    expect(e!.line![1]!.x).toBeGreaterThan(e!.line![0]!.x);
    expect(e!.trip).toBeUndefined();
    expect(e!.cattle).toEqual({ out: { cows: 2, oxen: 0 }, back: { cows: 0, oxen: 0 } });
  });
});

describe('výprava na trh ve scéně (markets.md – Rozhodnutí plánu 2, bod 2)', () => {
  /** Ves s výpravou na trh: vyrazí DAY, cesta 1 den, pobyt 3 dny, doma DAY + 8. */
  function withMarketTrip(day: number): ReturnType<typeof village> {
    const s = village();
    s.lastDay = day;
    s.trade!.expeditions = [
      {
        id: 9,
        kind: 'market',
        direction: 'E',
        trailId: -1,
        startedDay: DAY,
        give: { grain: 300 },
        get: {},
        porters: 12,
        days: 5,
        cost: 60,
        done: 0,
        destination: { cells: 2, firstStep: 'E' },
        market: {
          key: 'market:h:9',
          villageId: 'v-2',
          name: 'Lhota',
          wants: {},
          stayDays: 3,
          travelDays: 1,
          arriveDay: DAY + 1,
          returnDay: DAY + 5,
        },
      },
    ];
    s.labor = { day, shares: [] };
    return s;
  }

  it('bez stezky, čára ke kraji ve směru prvního kroku, jméno cílové vsi', () => {
    const [e] = sceneExpeditions(withMarketTrip(DAY));
    expect(e).toMatchObject({ id: 9, trailId: null, carriesOut: true, carriesBack: false });
    expect(e!.line![1]!.x).toBeGreaterThan(e!.line![0]!.x);
    expect(e!.trip).toEqual({ kind: 'trade', to: 'Lhota' });
  });

  it('výprava jen s mincemi nenese nic – mince nic neváží (plán 4)', () => {
    const s = withMarketTrip(DAY);
    s.trade!.expeditions[0]!.give = { coins: 20 };
    expect(sceneExpeditions(s)[0]).toMatchObject({ carriesOut: false, carriesBack: false });
    s.trade!.expeditions[0]!.give = { coins: 20, grain: 5 };
    expect(sceneExpeditions(s)[0]!.carriesOut).toBe(true);
  });

  it('okna podle kalendáře – ven od začátku DAY, domů před DAY + 5, každý den cesty stejná', () => {
    const at = (day: number) => sceneExpeditions(withMarketTrip(day))[0]!;
    // cesta tam DAY, pobyt DAY + 1 … DAY + 3, cesta zpět DAY + 4, doma DAY + 5
    expect(at(DAY).out.fromMilli).toBe(DAY * 1000);
    expect(at(DAY).back.toMilli).toBe((DAY + 5) * 1000);
    for (const day of [DAY + 1, DAY + 2, DAY + 4]) {
      expect([at(day).out, at(day).back]).toEqual([at(DAY).out, at(DAY).back]);
    }
  });
});

describe('nákup u sousedů vozem ve scéně (crafts.md – Nákup u sousedů, Vozy)', () => {
  it('karavana nákupu ukáže vozy vsi a s každým honáka a pomocníka', () => {
    const s = village();
    s.lastDay = DAY;
    s.trade!.expeditions = [];
    s.purchases = [
      {
        direction: 'N',
        startedDay: DAY - 2,
        group: 2,
        days: 12,
        tripDays: 6,
        done: 2,
        trailId: 3,
        edge: { x: 0, z: 960 },
        get: { toolsKg: 20 },
        pay: { grainKg: 1200 },
        carts: [4],
      },
    ];
    const [e] = sceneExpeditions(s);
    expect(e).toMatchObject({ trailId: 3, porters: 2, carts: [4], cartCrew: 2 });
    expect(e!.trip).toEqual({ kind: 'purchase', to: legacyNeighbourName(s.seed, 'N') });
    s.purchases[0]!.carts = undefined;
    expect(sceneExpeditions(s)[0]!.carts).toEqual([]);
  });
});

describe('rodina ve dvorci (lord.md – Co hráč vidí)', () => {
  it('obyvatelé dvorce od nejstaršího; cvičící muži mají dovednosti, ženy ne', () => {
    const s = village();
    const day = DAY;
    const arms = { bow: 64.4, combat: 51, riding: 0 };
    s.people.find((p) => p.id === 502)!.dwellingId = s.manorId!;
    s.people.find((p) => p.id === 500)!.dwellingId = s.manorId!;
    s.people.find((p) => p.id === 501)!.dwellingId = s.manorId!;
    s.people.find((p) => p.id === 503)!.dwellingId = s.manorId!;
    s.people.find((p) => p.id === 502)!.arms = arms;
    const family = manorFamily(s, day);
    const by = (id: number) => family.find((m) => m.id === id);
    expect(by(500)?.role).toBe('Vojvoda');
    expect(by(500)?.arms).toEqual({ bow: 0, combat: 0, riding: 0 });
    expect(by(502)?.arms).toEqual({ bow: 64, combat: 51, riding: 0 });
    expect(by(501)?.arms).toBeNull();
    expect(by(503)?.arms).toBeNull();
    expect(by(502)?.horse).toBe(false);
    const ages = family.map((m) => m.age);
    expect(ages).toEqual([...ages].sort((a, b) => b - a));
  });
});

describe('kupci a zbroj v pohledu na dvorec (markets.md – Rozhodnutí plánu 4, body 8 a 15)', () => {
  const STOP: MerchantStop = { key: '0,0,E', seed: 987654321, index: 0, length: 1 };

  it('ves se zastávkou: den příštího příjezdu, zbroj s cenou dne a objednávkou, den posledního příjezdu', () => {
    const s = village();
    s.merchantStops = [STOP];
    s.armsOrder = { swords: 2 };
    const manor = manorView(s, DAY)!;
    const next = nextMerchantVisit([STOP], DAY)!;
    expect(manor.market.merchantsDay).toBe(next.day);
    expect(manor.market.merchantsDay).toBeGreaterThanOrEqual(DAY);
    expect(manor.market.arms).toEqual([
      { good: 'swords', price: 20, ordered: 2 },
      { good: 'mailShirts', price: 80, ordered: 0 },
      { good: 'helmets', price: 40, ordered: 0 },
      // luky a svazky šípů (archery.md – Pravidla 6.22 a 6.23): 1,5 a 1⅓ mince, objednávka je bere stejně
      { good: 'bows', price: 1.5, ordered: 0 },
      { good: 'arrowBundles', price: 4 / 3, ordered: 0 },
    ]);
    expect(manor.market.merchantsArrived).toBeNull();
    // hladina trhu a poslední příjezd kupců
    s.market = {
      prices: {},
      visitors: [],
      nextOrder: 1,
      arrivals: [
        { name: '', day: DAY - 9, goods: [], merchants: true },
        { name: 'Lhota', day: DAY - 2, goods: [] },
        { name: '', day: DAY - 5, goods: [], merchants: true },
      ],
      level: 1.5,
    };
    const leveled = manorView(s, DAY)!.market;
    expect(leveled.arms[0]!.price).toBe(30);
    expect(leveled.merchantsArrived).toBe(DAY - 5);
  });

  it('objednané luky a svazky šípů jsou v objednávce a luky a šípy v zásobě vsi (archery.md)', () => {
    const s = village();
    s.merchantStops = [STOP];
    s.armsOrder = { bows: 2, arrowBundles: 3 };
    s.arms = { bows: 4, arrows: 48 };
    const { market } = manorView(s, DAY)!;
    expect(market.arms.find((a) => a.good === 'bows')!.ordered).toBe(2);
    expect(market.arms.find((a) => a.good === 'arrowBundles')!.ordered).toBe(3);
    // zásoba zboží: luky kusy, svazky = 48 šípů ÷ 24
    expect(market.stock.bows).toBe(4);
    expect(market.stock.arrowBundles).toBe(2);
  });

  it('kupci přijedou dnes: den příjezdu je dnešek, ne zítřek', () => {
    const s = village();
    s.merchantStops = [STOP];
    const visit = nextMerchantVisit([STOP], DAY)!;
    // den příjezdu zastávky je pevný; ve vsi s tímto dnem jako „dnes“ ho pohled nesmí posunout
    expect(manorView(s, visit.day)!.market.merchantsDay).toBe(visit.day);
  });

  it('ves bez stezky: žádná zbroj ani den', () => {
    const s = village();
    s.armsOrder = { swords: 2 };
    const { market } = manorView(s, DAY)!;
    expect(market.arms).toEqual([]);
    expect(market.merchantsDay).toBeNull();
    expect(market.merchantsArrived).toBeNull();
  });

  it('seed zastávky ani zastávky klientovi nejdou – ani v pohledu dvorce, ani v celém pohledu na ves', () => {
    const s = village();
    s.merchantStops = [STOP];
    expect(JSON.stringify(manorView(s, DAY))).not.toMatch(/987654321|merchantStops/);
    const real = generateLandscape(5);
    const found = foundVillage({
      seed: 3,
      day: DAY,
      dwellingPosition: { x: 0, z: 0, rotation: 0 },
    });
    found.merchantStops = [STOP];
    const view = buildVillageView(
      { id: 'v', settlementId: 's', name: 'Libice', state: found, version: 1 },
      real,
      DAY,
    );
    expect(JSON.stringify(view)).not.toMatch(/987654321|merchantStops/);
  });
});

describe('plot dvora ve dvorci (trade.md – Dvůr od prvního dne)', () => {
  it('stavba plotu dvorce nese postup práce, bez stavby pole chybí', () => {
    const s = village();
    expect(manorView(s, DAY)!.fence).toBeUndefined();
    s.constructions.push({
      id: 77,
      kind: 'manor-fence',
      startedDay: DAY,
      cost: 18,
      done: 4.5,
      dwellingType: null,
      position: null,
      dwellingId: s.manorId!,
      fieldId: null,
    } as VillageState['constructions'][number]);
    expect(manorView(s, DAY)!.fence).toEqual({ done: 4.5, cost: 18 });
    // plot cizího (jiného) obydlí dvorce se nezobrazí
    s.constructions[s.constructions.length - 1]!.dwellingId = 900;
    expect(manorView(s, DAY)!.fence).toBeUndefined();
  });
});

describe('otroci ve dvorci (markets.md – Pravidla 7)', () => {
  it('ves se 3 otroky (1 pokřtěný) nese počty, bez otroků pole chybí', () => {
    const s = village();
    expect(manorView(s, DAY)!.slaves).toBeUndefined();
    s.people.push(
      person(600, 30, 'male', { slave: true }),
      person(601, 30, 'female', { slave: true }),
      person(602, 30, 'male', { slave: true, faith: 'christian' }),
    );
    expect(manorView(s, DAY)!.slaves).toEqual({ all: 3, baptized: 1 });
  });
});

describe('prodej otroků v pohledu dvorce (markets.md – Rozhodnutí plánu 5, bod 8)', () => {
  it('ves se 2 prodejními otroky a nabídkou 1 bez trhu: počty a cena dne', () => {
    const s = village();
    s.people.push(
      person(600, 25, 'male', { slave: true }),
      person(601, 22, 'female', { slave: true }),
    );
    s.slavesForSale = 1;
    const { market } = manorView(s, DAY)!;
    expect(market.slaveSale).toEqual({ stock: 2, forSale: 1, price: 4 });
    expect(market.slaveSale!.stock).toBe(market.stock.slaves);
  });

  it('nabídka nad zásobou zůstane vidět; ves bez otroků a nabídky nemá nic', () => {
    const s = village();
    expect(manorView(s, DAY)!.market.slaveSale).toBeNull();
    s.slavesForSale = 3;
    expect(manorView(s, DAY)!.market.slaveSale).toEqual({ stock: 0, forSale: 3, price: 4 });
  });
});

// Sídlo vsi, jméno a vzhled dvorce a přestavba na kámen (manor.md – Rozhraní).

const YEAR_DAY = (year: number): number => dayIndexOf({ year, month: 3, day: 1 });
const sumOf = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

/** Ves se srubovým dvorcem se dvorem a vojvodou v domě 900, roku `year` (novinky podle roku). */
function villageWithManor(year: number): VillageState {
  const s = village();
  const day = YEAR_DAY(year);
  s.lastDay = day;
  s.dwellings[0] = {
    ...s.dwellings[0]!,
    type: 'dvorec-srub',
    plot: { cell: { x: 4, y: 4 }, variant: 'center', yard: { x: 5, y: 4 } },
  };
  s.dynasty = { lordId: 500, lords: [] };
  s.discoveries = { logHouse: 800, stoneManor: 950, rychta: 1200 };
  return s;
}

/** Totéž s huť, stavbyvedoucími a lomem – přestavba na kámen jde. */
function withLodgeAndQuarry(year: number): VillageState {
  const s = villageWithManor(year);
  let id = 700;
  for (const mason of MASON_CRAFTS) {
    s.people.push({
      id: id++,
      bornDay: s.lastDay - 30 * 365,
      dwellingId: s.dwellings[0]!.id,
      sex: 'male',
      faith: 'christian',
      mason,
    });
  }
  s.lodge = { circle: 'carolingian', invitedDay: s.lastDay - 60 };
  s.quarries = [{ outcropId: 7, x: 300, z: 0, rotation: 0, builtDay: s.lastDay - 10 }];
  return s;
}

describe('sídlo a vzhled dvorce (manor.md – Rozhraní)', () => {
  it('ves bez dvorce – panel na domě vojvody', () => {
    const s = villageWithManor(1000);
    s.manorId = null;
    s.dwellings = s.dwellings.filter((d) => d.id === 900);
    const v = manorView(s, s.lastDay)!;
    expect(v.dwellingId).toBe(900);
    expect(v.look).toEqual({ name: 'Dům vojvody', icon: 'polozemnice' });
    expect(v.stone).toBeUndefined();
    expect(v.family?.length).toBeGreaterThan(0);
  });

  it('dvorec, srubový dvorec a rychta – jméno a ikona', () => {
    const early = villageWithManor(900);
    early.dwellings[0] = { ...early.dwellings[0]!, type: 'dvorec' };
    expect(manorView(early, early.lastDay)!.look).toEqual({
      name: 'Dvorec vojvody',
      icon: 'dvorec',
    });
    const log = villageWithManor(1000);
    expect(manorView(log, log.lastDay)!.look).toEqual({
      name: 'Dvorec vojvody',
      icon: 'dvorec-srub',
    });
    const rychta = villageWithManor(1250);
    expect(manorView(rychta, rychta.lastDay)!.look).toEqual({ name: 'Rychta', icon: 'rychta' });
  });

  it('kamenný dvorec – jméno a ikona kamene, po novince rychta i on je Rychta', () => {
    const s = villageWithManor(1000);
    s.dwellings[0] = { ...s.dwellings[0]!, stone: true };
    expect(manorView(s, s.lastDay)!.look).toEqual({ name: 'Kamenný dvorec', icon: 'dvorec-kamen' });
    expect(manorView(s, s.lastDay)!.stone).toBeUndefined();
    const late = villageWithManor(1250);
    late.dwellings[0] = { ...late.dwellings[0]!, stone: true };
    expect(manorView(late, late.lastDay)!.look).toEqual({ name: 'Rychta', icon: 'rychta' });
  });
});

describe('Přestavět na kámen v pohledu dvorce', () => {
  it('bez novinky chybí, bez huti důvod, s hutí a lomem cena', () => {
    const early = villageWithManor(900);
    expect(manorView(early, early.lastDay)!.stone).toBeUndefined();
    const noLodge = villageWithManor(1000);
    expect(manorView(noLodge, noLodge.lastDay)!.stone?.blocked).toBe(STONE_MANOR_NO_LODGE);
    const ready = withLodgeAndQuarry(1000);
    const stone = manorView(ready, ready.lastDay)!.stone!;
    expect(NOT_YET_KNOWN).not.toBe(stone.blocked);
    expect(stone.blocked).toBeNull();
    expect(stone.laborManDays).toBeCloseTo(sumOf(Object.values(stoneManorCost().work)), 6);
    expect(stone.limeT).toBeCloseTo(stoneManorCost().limeT, 6);
    expect(stone.stoneM3).toBeCloseTo(stoneManorCost().stoneM3, 6);
    expect(stone.logs).toBe(Math.ceil(stoneManorCost().woodKg / 100));
    expect(stone.roof).toBeUndefined();
  });

  it('shořelý kamenný dvorec – panel na domě vojvody nese Postavit střechu', () => {
    const s = withLodgeAndQuarry(1000);
    s.dwellings[0] = { ...s.dwellings[0]!, stone: true, roofBurnedDay: s.lastDay };
    s.manorId = s.dwellings[0]!.id; // vyhořelý dvorec drží roli dál
    s.people = s.people.map((p) =>
      p.dwellingId === s.dwellings[0]!.id ? { ...p, dwellingId: 900 } : p,
    );
    const v = manorView(s, s.lastDay)!;
    expect(v.dwellingId).toBe(900);
    expect(v.stone?.roof).toBe(true);
    expect(v.stone?.blocked).toBeNull();
    expect(v.stone?.laborManDays).toBeCloseTo(sumOf(Object.values(stoneManorRoofCost().work)), 6);
    expect(v.stone?.limeT).toBe(0);
    expect(v.stone?.stoneM3).toBe(0);
    // střechu staví muži vsi, huť není potřeba
    delete s.lodge;
    expect(manorView(s, s.lastDay)!.stone?.blocked).toBeNull();
  });

  it('shořelý dvorec nese tlačítko střechy i sám, ve vsi bez vojvody (bez sídla)', () => {
    const s = withLodgeAndQuarry(1000);
    const burnt = s.dwellings[0]!;
    s.dwellings[0] = { ...burnt, stone: true, roofBurnedDay: s.lastDay };
    s.manorId = burnt.id;
    s.people = [];
    expect(manorView(s, s.lastDay)).toBeNull();
    const v = burntManorView(s)!;
    expect(v.dwellingId).toBe(burnt.id);
    expect(v.stone.roof).toBe(true);
    expect(v.stone.blocked).toBeNull();
    // dvorec, který stojí, panel střechy nemá
    const whole = withLodgeAndQuarry(1000);
    expect(burntManorView(whole)).toBeUndefined();
  });
});
