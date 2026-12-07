import {
  villageCrossingMilliDays,
  villageTravelFacts,
  type TradeExpedition,
  type VillageState,
} from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import { sceneExpeditions } from '../caravan-view';

// Vlastní výpravy ve scéně v čase výpočtu (travel.md – Pravidla 4; Martin 5. 12. 2026: „2, stejné
// tempo a vidět je ve scéně“): okna na domovské mapě v tisícinách herního dne – ven od začátku dne
// odchodu po `homeMilli`, domů `homeMilli` před začátkem dne návratu.

/** Ves s dvorcem na (0, 0) a hotovou stezkou kostry 900 m daného stupně (čas přejezdu mapy). */
function state(
  expeditions: TradeExpedition[],
  grade: 'trodden' | 'improved' | null = 'trodden',
): VillageState {
  return {
    lastDay: 502,
    seed: 1,
    manorId: 1,
    dwellings: [
      {
        id: 1,
        type: 'dvorec',
        builtDay: 0,
        condition: 1,
        position: { x: 0, z: 0, rotation: 0 },
      },
    ],
    constructions: [],
    people: [],
    trails: grade === null ? [] : [{ id: 7, builtDay: 0, lengthM: 900, pieces: [{ roadId: 3 }] }],
    roads: {
      roads:
        grade === null
          ? []
          : [
              {
                id: 3,
                grade,
                points: [
                  { x: 0, z: 0 },
                  { x: 900, z: 0 },
                ],
              },
            ],
    },
    trade: { expeditions, nextId: 9 },
  } as unknown as VillageState;
}

/** Výprava na trh: odchod 500, u cíle 505, pobyt den, doma 511. */
function market(over: Partial<TradeExpedition> = {}): TradeExpedition {
  return {
    id: 4,
    kind: 'market',
    direction: 'N',
    trailId: -1,
    startedDay: 500,
    give: { meat: 100 },
    get: {},
    porters: 3,
    days: 11,
    cost: 33,
    done: 6,
    destination: { cells: 1, firstStep: 'N' },
    market: {
      key: 'm',
      villageId: 'v',
      name: 'Olšany',
      wants: {},
      stayDays: 1,
      travelDays: 5,
      arriveDay: 505,
      returnDay: 511,
    },
    ...over,
  } as TradeExpedition;
}

describe('vlastní výprava ve scéně – okna z výpočtu', () => {
  it('výprava na trh – ven od začátku dne odchodu po homeMilli, domů homeMilli před dnem návratu', () => {
    const [e] = sceneExpeditions(state([market({ homeMilli: 2_582 })]));
    expect(e!.out).toEqual({ fromMilli: 500_000, toMilli: 502_582 });
    expect(e!.back).toEqual({ fromMilli: 508_418, toMilli: 511_000 });
  });

  it('zásilka – domů před koncem jejích dní (startedDay + days)', () => {
    const shipment = market({ kind: 'shipment', homeMilli: 1_500, days: 8 });
    delete shipment.market;
    const [e] = sceneExpeditions(state([shipment]));
    expect(e!.out).toEqual({ fromMilli: 500_000, toMilli: 501_500 });
    expect(e!.back).toEqual({ fromMilli: 506_500, toMilli: 508_000 });
  });

  it('výprava bez homeMilli – okno z dnešní stezky', () => {
    const s = state([market()]);
    const [e] = sceneExpeditions(s);
    expect(e!.out.toMilli - e!.out.fromMilli).toBe(
      Math.round(villageCrossingMilliDays(villageTravelFacts(s)) / 2),
    );
    expect(e!.back.toMilli).toBe(511_000);
    // ves bez stezky kostry – typický přejezd mapy
    const bare = state([market()], null);
    const [b] = sceneExpeditions(bare);
    expect(b!.out.toMilli - b!.out.fromMilli).toBe(Math.round(villageCrossingMilliDays(null) / 2));
  });

  it('stezka vylepšená během cesty – okno se nehne', () => {
    const before = sceneExpeditions(state([market({ homeMilli: 2_582 })], 'trodden'))[0]!;
    const after = sceneExpeditions(state([market({ homeMilli: 2_582 })], 'improved'))[0]!;
    expect([after.out, after.back]).toEqual([before.out, before.back]);
    // bez uloženého času by se okno s lepší stezkou zkrátilo
    const legacyBefore = sceneExpeditions(state([market()], 'trodden'))[0]!;
    const legacyAfter = sceneExpeditions(state([market()], 'improved'))[0]!;
    expect(legacyAfter.out.toMilli).toBeLessThan(legacyBefore.out.toMilli);
  });

  it('výprava člunem – okna z výpočtu, po stezce nejde nikdo (čluny kreslí sceneBoats)', () => {
    const [e] = sceneExpeditions(state([market({ homeMilli: 2_582, boats: [1] })]));
    expect(e).toMatchObject({ porters: 0, carts: [], boats: [1] });
    expect(e!.out.fromMilli).toBe(500_000);
  });
});

describe('výprava na trh a tlačítko Domů (trade.md – Návrat výpravy)', () => {
  it('jde ven a ještě nedošla – Domů jde i kovář a partner; u cíle a zásilka bez dávek ne', () => {
    // ves spočtená do 502, výprava u cíle 505 – otočí se ráno 503
    expect(sceneExpeditions(state([market()]))[0]!.home).toBe('ready');
    const atMarket = market();
    atMarket.market!.arriveDay = 503;
    expect(sceneExpeditions(state([atMarket]))[0]!.home).toBeUndefined();
    // Martin 7. 12. 2026: „Ano, mají“
    expect(sceneExpeditions(state([market({ by: 'smith' })]))[0]!.home).toBe('ready');
    expect(sceneExpeditions(state([market({ by: 'kin' })]))[0]!.home).toBe('ready');
    const shipment = market({ kind: 'shipment', days: 8 });
    delete shipment.market;
    expect(sceneExpeditions(state([shipment]))[0]!.home).toBeUndefined();
  });

  it('zásilka dávek pánovi – Domů, dokud nedošla; otočená nese zpátky vše a lidi', () => {
    const levy = market({
      kind: 'shipment',
      purpose: 'levy',
      arriveDay: 504,
      shipmentId: 's1',
      days: 8,
      homeMilli: 1_000,
      give: { grain: 300, cows: 1 },
      givePeople: {
        families: 0,
        men: 1,
        women: 0,
        people: 1,
        members: [{ sex: 'male', bornDay: 0, group: 'man' }],
      },
    });
    delete levy.market;
    expect(sceneExpeditions(state([levy]))[0]!.home).toBe('ready');
    // otočená ráno 502 (šla 2 dny) – nosiči doma 504
    const turned = { ...levy, turnedDay: 502, days: 4, cost: 12 };
    const [e] = sceneExpeditions(state([turned]));
    expect(e!.home).toBe('turned');
    expect(e!.goods).toEqual({ out: { grain: 300, cows: 1 }, back: { grain: 300, cows: 1 } });
    expect(e!.carriesBack).toBe(true);
    expect(e!.cattle).toEqual({ out: { cows: 1, oxen: 0 }, back: { cows: 1, oxen: 0 } });
    expect(e!.coming).toEqual([{ sex: 'male', age: 1 }]);
    expect(e!.back).toEqual({ fromMilli: 503_000, toMilli: 504_000 });
  });

  it('otočená – jde domů se vším, co nesla; okna zrcadlem do nového dne návratu', () => {
    const turned = market({ homeMilli: 2_582, give: { grain: 300, cows: 1 } });
    // otočená ráno 502, šla 2 dny – doma 504
    turned.market = { ...turned.market!, turnedDay: 502, returnDay: 504 };
    const [e] = sceneExpeditions(state([turned]));
    expect(e!.home).toBe('turned');
    expect(e!.goods).toEqual({ out: { grain: 300, cows: 1 }, back: { grain: 300, cows: 1 } });
    expect(e!.carriesBack).toBe(true);
    expect(e!.cattle).toEqual({ out: { cows: 1, oxen: 0 }, back: { cows: 1, oxen: 0 } });
    expect(e!.out).toEqual({ fromMilli: 500_000, toMilli: 502_000 });
    expect(e!.back).toEqual({ fromMilli: 502_000, toMilli: 504_000 });
  });
});
