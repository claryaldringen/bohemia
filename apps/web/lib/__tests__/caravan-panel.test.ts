import { describe, expect, it } from 'vitest';
import { CARAVANS, type TravellerOnCell } from '@bohemia/game';
import { caravanPanel, ownCaravanFigures, ownCaravanKey } from '../caravan-panel';
import { MERCHANT_CARTS } from '../scene/travellers';
import type { SceneExpedition } from '../village-view';

// Panel karavany (markets.md – Dálkové karavany, Panel karavany; Martin 6. 12. 2026): kdo to je,
// lidé, vozy, zvířata, co vezou a kam jdou – z odpovědi `/api/travellers` a výprav vsi scény.

const CELL = { x: 0, y: 0 };
const base = {
  prev: CELL,
  next: CELL,
  enterMs: 0,
  exitMs: 1000,
  waiting: false,
};

const merchants: TravellerOnCell = {
  ...base,
  key: 'caravan:600:1',
  kind: 'caravan',
  toVillageId: 'v-lhota',
  toName: 'Lhota',
};

const expedition: SceneExpedition = {
  id: 7,
  trailId: 1,
  porters: 3,
  carts: [11],
  cartCrew: 2,
  leaving: [],
  coming: [],
  carriesOut: true,
  carriesBack: true,
  out: { fromMilli: 0, toMilli: 100 },
  back: { fromMilli: 900, toMilli: 1000 },
  trip: { kind: 'trade', to: 'Lhota' },
  goods: { out: { grain: 120, meat: 0 }, back: { cheese: 5 } },
};

describe('caravanPanel', () => {
  it('kupci – lidé, vozy a voli z pravidel, ves se zastávkou, bez nákladu nic nevezou', () => {
    expect(caravanPanel('caravan:600:1', [merchants], 'v1', [])).toEqual({
      who: 'merchants',
      home: null,
      people: CARAVANS.people,
      carts: MERCHANT_CARTS,
      animals: CARAVANS.animals,
      goods: [],
      to: { kind: 'village', name: 'Lhota' },
    });
    const out = { ...merchants, toVillageId: undefined, toName: undefined };
    expect(caravanPanel('caravan:600:1', [out], 'v1', [])?.to).toEqual({ kind: 'out' });
  });

  it('kupci s nákladem – ikony zboží s čísly (plán kupecké ekonomiky – Úloha 3b)', () => {
    const loaded = { ...merchants, cargo: { honey: 120, wax: 0, furs: 3 } };
    expect(caravanPanel('caravan:600:1', [loaded], 'v1', [])?.goods).toEqual([
      { good: 'honey', amount: 120 },
      { good: 'furs', amount: 3 },
    ]);
  });

  it('lidé jiné vsi – domovská ves, posádka nohy, domů', () => {
    const leg: TravellerOnCell = {
      ...base,
      key: 'people:3:back',
      kind: 'people',
      party: { people: 5, carts: 1, cattle: 2, horses: 1 },
      homeVillageId: 'v2',
      homeName: 'Hradec',
      back: true,
    };
    expect(caravanPanel('people:3:back', [leg], 'v1', [])).toEqual({
      who: 'other',
      home: 'Hradec',
      people: 5,
      carts: 1,
      animals: 3,
      goods: [],
      to: { kind: 'home' },
    });
  });

  it('výprava vsi scény – posádka z registru, náklad tam a cíl, zpátky náklad domů', () => {
    const there: TravellerOnCell = {
      ...base,
      key: 'trade:7:there',
      kind: 'market',
      party: { people: 5, carts: 1, cattle: 0, horses: 0 },
      homeVillageId: 'v1',
      expeditionId: 7,
    };
    const key = ownCaravanKey(7);
    expect(caravanPanel(key, [there], 'v1', [expedition])).toEqual({
      who: 'own',
      home: null,
      people: 5,
      carts: 1,
      animals: 0,
      goods: [{ good: 'grain', amount: 120 }],
      to: { kind: 'village', name: 'Lhota' },
    });
    const back = { ...there, key: 'trade:7:back', back: true as const };
    const home = caravanPanel(key, [back], 'v1', [expedition]);
    expect(home?.goods).toEqual([{ good: 'cheese', amount: 5 }]);
    expect(home?.to).toEqual({ kind: 'home' });
    // bez nohy v registru (hlouček u dvorce) – výprava ze stavu vsi
    expect(caravanPanel(key, [], 'v1', [expedition])).toMatchObject({
      who: 'own',
      people: 3 + 2,
      carts: 1,
      to: { kind: 'village', name: 'Lhota' },
    });
  });

  it('kdo už mapou nejde – nic', () => {
    expect(caravanPanel('caravan:600:9', [merchants], 'v1', [])).toBeNull();
    expect(caravanPanel(ownCaravanKey(8), [], 'v1', [expedition])).toBeNull();
  });
});

describe('caravanPanel – tlačítko Domů (trade.md – Návrat výpravy)', () => {
  const ready: SceneExpedition = { ...expedition, home: 'ready' };

  it('výprava vsi, která jde ven – Domů s id výpravy; cestou zpět ne', () => {
    expect(caravanPanel(ownCaravanKey(7), [], 'v1', [ready])?.turnable).toBe(7);
    const back: TravellerOnCell = {
      ...base,
      key: 'market:v1:7:back',
      kind: 'market',
      homeVillageId: 'v1',
      expeditionId: 7,
      back: true,
    };
    expect(caravanPanel(ownCaravanKey(7), [back], 'v1', [ready])?.turnable).toBeUndefined();
    expect(caravanPanel(ownCaravanKey(7), [], 'v1', [expedition])?.turnable).toBeUndefined();
  });

  it('otočená výprava jde domů se vším, co nesla, bez tlačítka', () => {
    const turned: SceneExpedition = {
      ...expedition,
      home: 'turned',
      goods: { out: { grain: 120 }, back: { grain: 120 } },
    };
    expect(caravanPanel(ownCaravanKey(7), [], 'v1', [turned])).toMatchObject({
      to: { kind: 'home' },
      goods: [{ good: 'grain', amount: 120 }],
    });
    expect(caravanPanel(ownCaravanKey(7), [], 'v1', [turned])?.turnable).toBeUndefined();
  });

  it('noha registru vlastní výpravy na jiné mapě – Domů jen u vlastní vsi a cestou ven', () => {
    const there: TravellerOnCell = {
      ...base,
      key: 'market:v1:7:there',
      kind: 'market',
      homeVillageId: 'v1',
      expeditionId: 7,
      party: { people: 3, carts: 1, cattle: 0, horses: 0 },
    };
    expect(caravanPanel(there.key, [there], 'v1', [ready])?.turnable).toBe(7);
    expect(caravanPanel(there.key, [there], 'v2', [ready])?.turnable).toBeUndefined();
    expect(caravanPanel(there.key, [there], 'v1', [expedition])?.turnable).toBeUndefined();
    const turned: SceneExpedition = { ...expedition, home: 'turned' };
    expect(caravanPanel(there.key, [there], 'v1', [turned])?.to).toEqual({ kind: 'home' });
  });
});

describe('ownCaravanFigures – kroužky pod lidmi výpravy vsi (markets.md – Panel karavany)', () => {
  it('výběr výpravy vsi – předpona klíčů postav její karavany (každá jízda)', () => {
    expect(ownCaravanFigures(ownCaravanKey(9))).toBe('caravan:9:');
    expect(ownCaravanFigures(ownCaravanKey('purchase:N:5'))).toBe('caravan:purchase:N:5:');
    // předpona s dvojtečkou – výprava 1 nevybere postavy výpravy 12
    expect('caravan:12:5000:porter:0'.startsWith(ownCaravanFigures(ownCaravanKey(1))!)).toBe(false);
  });

  it('karavana kupců, cesta jiné vsi a žádný výběr – nic (kroužky kreslí vojsko)', () => {
    expect(ownCaravanFigures('caravan:600:0')).toBeNull();
    expect(ownCaravanFigures(null)).toBeNull();
  });
});
