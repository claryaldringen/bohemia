import { describe, expect, it } from 'vitest';
import { advanceVillage } from '../../core/simulate';
import type { VillageEvent } from '../../core/inbox';
import { dayIndexOf } from '../../../calendar';
import type { MarketOrder, Person, ShipmentBody, VillageState } from '../../types';
import { applyMarketResult, departMarket } from '../market-trip';
import { marketResult } from '../market';
import {
  TURN_AT_MARKET,
  TURN_AT_TARGET,
  TURN_GONE,
  TURN_HOMEWARD,
  TURN_NOT_TRIP,
  turnExpeditionHome,
  turnHomeRefusal,
  turnMarketTripHome,
} from '../market-turn';
import { dispatchShipment, receiveShipment } from '../../../vassalage/shipment';
import { DAY, bundle, sender, stagesOf } from '../../../vassalage/__tests__/shipment-fixtures';
import { D, homeVillage, target } from './market-fixtures';

// Návrat výpravy na rozkaz – tlačítko Domů (trade.md – Jak je postavené, Návrat výpravy; Martin
// 6. 12. 2026: „U výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“): výprava, která jde ven, se
// otočí a vrátí se stejnou cestou se vším, co nese – nic neprodá ani nekoupí.

const ORDER: MarketOrder = { give: { grain: 300 }, wants: { cows: 1 }, stayDays: 1 };

/** Vlkov poslal v den D výpravu do Lhoty – vyrazí D + 1, na trhu D + 7, doma D + 14. */
function sent(): { state: VillageState; id: number; key: string } {
  const out = departMarket(homeVillage(), D, ORDER, target);
  if (!out.ok) throw new Error(out.reason);
  const e = out.state.trade!.expeditions.at(-1)!;
  return { state: out.state, id: e.id, key: out.trip.key };
}

describe('turnMarketTripHome – výprava se otočí domů', () => {
  it('den návratu = den otočení + cesta zpět stejnou cestou; do odchozí schránky market-turn', () => {
    const { state, id, key } = sent();
    // hráč klikne v den D + 2 – otočí se ráno D + 3, šla 2 dny (D + 1, D + 2), doma D + 5
    const turned = turnMarketTripHome(state, D + 2, id);
    if (!turned.ok) throw new Error(turned.reason);
    expect(turned.returnDay).toBe(D + 5);
    const e = turned.state.trade!.expeditions.find((x) => x.id === id)!;
    expect(e.market).toMatchObject({ turnedDay: D + 3, returnDay: D + 5, arriveDay: D + 7 });
    expect(e.days).toBe(4);
    expect(e.cost).toBe(e.porters * 4);
    expect(turned.state.outbox!.at(-1)).toEqual({
      villageId: 'm',
      day: D + 3,
      ref: `${key}:turn`,
      body: { kind: 'market-turn', key, returnDay: D + 5 },
    });
    // vstupní stav se nemění
    expect(state.trade!.expeditions.find((x) => x.id === id)!.market!.turnedDay).toBeUndefined();
  });

  it('otočená v den odeslání se vrátí hned ráno dne odjezdu', () => {
    const { state, id } = sent();
    const turned = turnMarketTripHome(state, D, id);
    expect(turned).toMatchObject({ ok: true, returnDay: D + 1 });
  });

  it('odmítne výpravu na trhu, vracející se a neznámou', () => {
    const { state, id } = sent();
    // ráno D + 7 je na trhu – v den D + 6 už se otočit nestihne
    expect(turnMarketTripHome(state, D + 6, id)).toEqual({ ok: false, reason: TURN_AT_MARKET });
    expect(turnMarketTripHome(state, D + 2, 999)).toEqual({ ok: false, reason: TURN_GONE });
    const turned = turnMarketTripHome(state, D + 2, id);
    if (!turned.ok) throw new Error(turned.reason);
    expect(turnMarketTripHome(turned.state, D + 3, id)).toEqual({
      ok: false,
      reason: TURN_HOMEWARD,
    });
    const e = state.trade!.expeditions.find((x) => x.id === id)!;
    // kovář a partner na žádost jiné vsi Domů mají (Martin 7. 12. 2026: „Ano, mají“)
    expect(turnHomeRefusal({ ...e, by: 'smith' }, D + 2)).toBeNull();
    expect(turnHomeRefusal({ ...e, by: 'kin' }, D + 2)).toBeNull();
    expect(turnHomeRefusal({ ...e, by: 'villagers' }, D + 2)).toBeNull();
    expect(turnHomeRefusal({ ...e, by: 'steward' }, D + 2)).toBeNull();
    // výprava k dřívějšímu sousedovi (nová nevyrazí) a zásilka bez dávek tlačítko nemají
    const plain = structuredClone(e);
    delete plain.market;
    expect(turnHomeRefusal({ ...plain, kind: 'shipment' }, D + 2)).toBe(TURN_NOT_TRIP);
    expect(turnHomeRefusal({ ...plain, kind: undefined }, D + 2)).toBe(TURN_NOT_TRIP);
  });

  it('kovář jde domů s výpravou – doma je v nový den návratu', () => {
    const { state, id } = sent();
    const s = structuredClone(state);
    s.trade!.expeditions.find((x) => x.id === id)!.by = 'smith';
    const smith = s.people.find((p) => p.sex === 'male' && !p.away)!;
    smith.away = { kind: 'craft', untilDay: D + 14 };
    const turned = turnMarketTripHome(s, D + 2, id);
    if (!turned.ok) throw new Error(turned.reason);
    expect(turned.returnDay).toBe(D + 5);
    expect(turned.state.people.find((p) => p.id === smith.id)!.away).toEqual({
      kind: 'craft',
      untilDay: D + 5,
    });
  });

  it('člunem zpět proti proudu – cesta zpět poměrem dní tam a zpět', () => {
    const { state, id } = sent();
    const e = state.trade!.expeditions.find((x) => x.id === id)!;
    // po proudu 3 dny, proti proudu 7: po 2 dnech plavby ⌈2 × 7 ÷ 3⌉ = 5 dní zpět
    e.market = { ...e.market!, boats: 1, travelDays: 3, backDays: 7, arriveDay: D + 4 };
    e.boats = [1];
    expect(turnMarketTripHome(state, D + 2, id)).toMatchObject({ ok: true, returnDay: D + 8 });
  });
});

describe('otočená výprava doma', () => {
  /** Ves po otočení a výsledek `turned` ve schránce na den návratu (jako ho zapíše pošta). */
  function turnedHome(): { state: VillageState; events: VillageEvent[] } {
    const { state, id } = sent();
    const turned = turnMarketTripHome(state, D + 2, id);
    if (!turned.ok) throw new Error(turned.reason);
    const arrival = state.outbox!.find((m) => m.body.kind === 'market-arrive')!;
    if (arrival.body.kind !== 'market-arrive') throw new Error('Chybí příjezd.');
    const result = marketResult(arrival.body.arrival, { turned: true });
    const s = structuredClone(turned.state);
    delete s.outbox;
    return {
      state: s,
      events: [
        {
          id: 'r',
          seq: 1,
          villageId: 'h',
          day: D + 5,
          body: { kind: 'market-result', result, from: 'h' },
        },
      ],
    };
  }

  it('v den návratu přinese vše, co nesla; nic neprodala, zakázky ani ceny nezapíše', () => {
    const { state, events } = turnedHome();
    const before = state.storesKg;
    const back = advanceVillage(state, D + 5, null, null, events);
    expect(back.trade!.expeditions.filter((e) => e.kind === 'market')).toEqual([]);
    expect(back.chronicle.find((e) => e.kind === 'market-returned')).toMatchObject({
      villageName: 'Lhota',
      sold: {},
      bought: {},
      unsold: { grain: 300 },
      turned: true,
    });
    expect(back.orders ?? []).toEqual([]);
    expect(back.news ?? []).toEqual([]);
    // obilí zpátky v sýpce (ves mezitím jedla – proti téže vsi bez výsledku)
    const without = advanceVillage(state, D + 5, null, null, []);
    expect(back.storesKg - without.storesKg).toBeCloseTo(300, 0);
    expect(without.storesKg).toBeLessThan(before + 1);
  });

  it('výsledek nezávisí na tom, po jakých kouscích se ves dopočítá', () => {
    const { state, events } = turnedHome();
    const whole = advanceVillage(state, D + 8, null, null, events);
    let pieces = state;
    for (let day = D + 1; day <= D + 8; day++) {
      pieces = advanceVillage(pieces, day, null, null, events);
    }
    expect(JSON.stringify(pieces)).toBe(JSON.stringify(whole));
  });

  it('applyMarketResult s turned – zakázky u hostitele nechá být (nic neodmítne)', () => {
    const { state, events } = turnedHome();
    const s = structuredClone(state);
    // výprava jela i pro keramiku, kterou má u Lhoty objednanou – zakázka zůstane otevřená
    s.trade!.expeditions.find((e) => e.kind === 'market')!.market!.wants = { pottery: 5 };
    s.orders = [
      { villageId: 'm', name: 'Lhota', good: 'pottery', amount: 5, day: D - 3, status: 'open' },
    ];
    const body = events[0]!.body;
    if (body.kind !== 'market-result') throw new Error('Chybí výsledek.');
    applyMarketResult(s, D + 5, body.result);
    expect(s.orders).toEqual([
      { villageId: 'm', name: 'Lhota', good: 'pottery', amount: 5, day: D - 3, status: 'open' },
    ]);
  });
});

describe('zásilka dávek pánovi – Domů (Martin 7. 12. 2026: „Ano, mají“)', () => {
  /** Ves poslala v den DAY zásilku dávek 400 kg obilí 3 mapy daleko (zásilka v databázi `s1`). */
  function shipped(purpose = 'levy'): { state: VillageState; id: number; arrivesDay: number } {
    const out = dispatchShipment(sender(), DAY, {
      bundle: bundle({ grainKg: 400 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: 'E',
      purpose,
    });
    if (!out.ok) throw new Error(out.reason);
    const e = out.state.trade!.expeditions.at(-1)!;
    e.shipmentId = 's1';
    return { state: out.state, id: e.id, arrivesDay: out.arrivesDay };
  }

  it('zásilka si pamatuje účel a den příchodu do cíle', () => {
    const { state, id, arrivesDay } = shipped();
    const e = state.trade!.expeditions.find((x) => x.id === id)!;
    expect(e).toMatchObject({ kind: 'shipment', purpose: 'levy', arriveDay: arrivesDay });
    expect(arrivesDay).toBeGreaterThan(DAY + 2);
  });

  it('otočí se ráno dne po kliknutí a doma je za tolik dní, kolik šla ven', () => {
    const { state, id } = shipped();
    const turned = turnExpeditionHome(state, DAY + 1, id);
    if (!turned.ok) throw new Error(turned.reason);
    // otočí se ráno DAY + 2, šla 2 dny – doma DAY + 4
    expect(turned).toMatchObject({ returnDay: DAY + 4, shipmentId: 's1', turnedDay: DAY + 2 });
    const e = turned.state.trade!.expeditions.find((x) => x.id === id)!;
    expect(e.turnedDay).toBe(DAY + 2);
    expect(e.days).toBe(4);
    expect(e.cost).toBe(e.porters * 4);
    expect(state.trade!.expeditions.find((x) => x.id === id)!.turnedDay).toBeUndefined();
  });

  it('odmítne došlou, otočenou a zásilku jiného účelu', () => {
    const { state, id, arrivesDay } = shipped();
    expect(turnExpeditionHome(state, arrivesDay - 1, id)).toEqual({
      ok: false,
      reason: TURN_AT_TARGET,
    });
    const turned = turnExpeditionHome(state, DAY + 1, id);
    if (!turned.ok) throw new Error(turned.reason);
    expect(turnExpeditionHome(turned.state, DAY + 2, id)).toEqual({
      ok: false,
      reason: TURN_HOMEWARD,
    });
    const ransom = shipped('ransom');
    expect(turnExpeditionHome(ransom.state, DAY + 1, ransom.id)).toEqual({
      ok: false,
      reason: TURN_NOT_TRIP,
    });
  });

  it('vrácená otočená zásilka – kronika řekne, že se vrátila na rozkaz', () => {
    const { state } = shipped();
    const s = structuredClone(state);
    const body = dispatchShipment(sender(), DAY, {
      bundle: bundle({ grainKg: 400 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: 'E',
      purpose: 'levy',
      toName: 'Lhota',
    });
    if (!body.ok) throw new Error(body.reason);
    const events = receiveShipment(s, DAY + 4, {
      ...body.body,
      fromName: 'Lhota',
      returned: true,
      turned: true,
    });
    expect(events.at(-1)).toMatchObject({
      kind: 'shipment-received',
      villageName: 'Lhota',
      returned: true,
      turned: true,
    });
  });
});

describe('kovář a partner otočení domů – zpráva vsi, která o ně žádala', () => {
  function told(body: Extract<VillageEvent['body'], { kind: 'trip-turned' }>): VillageState {
    const events: VillageEvent[] = [{ id: 't', seq: 1, villageId: 'h', day: D + 1, body }];
    return advanceVillage(homeVillage(), D + 1, null, null, events);
  }

  it('kovář nepřijde – kronika se jménem jeho vsi', () => {
    const next = told({
      kind: 'trip-turned',
      key: 'market:m:3',
      by: 'smith',
      fromVillageId: 'm',
      fromName: 'Lhota',
    });
    expect(next.chronicle.filter((e) => e.kind === 'trip-turned')).toEqual([
      { day: D + 1, kind: 'trip-turned', by: 'smith', villageName: 'Lhota', villageId: 'm' },
    ]);
  });

  it('ženich nepřijde – svatba se nekoná', () => {
    const next = told({
      kind: 'trip-turned',
      key: 'market:m:4',
      by: 'kin',
      fromVillageId: 'm',
      fromName: 'Lhota',
      groom: true,
    });
    expect(next.chronicle.find((e) => e.kind === 'trip-turned')).toMatchObject({
      by: 'kin',
      groom: true,
      villageName: 'Lhota',
    });
  });
});

// Sníh zpomalí i cestu zpět po otočení (travel.md – Pravidla 1, sníh; Martin 7. 12. 2026): ven
// v listopadu bez sněhu, zpět v prosinci sněhem – zpět déle, než šla ven.
describe('Domů v zimě – cesta zpět se sněhem podle dnů, kdy jde', () => {
  it('výprava na trh: 2 dny ven v listopadu, zpět v prosinci 3 dny', () => {
    const day = dayIndexOf({ year: 601, month: 11, day: 28 });
    const out = departMarket(homeVillage(), day, ORDER, target);
    if (!out.ok) throw new Error(out.reason);
    const id = out.state.trade!.expeditions.at(-1)!.id;
    // vyrazí 29. 11., klik 30. 11. – otočí se ráno 1. 12., šla 2 dny, zpět ⌈2 ÷ 0,75⌉ = 3 dny
    const turned = turnMarketTripHome(out.state, day + 2, id);
    expect(turned).toMatchObject({ ok: true, returnDay: day + 6 });
  });

  it('zásilka dávek: 2 dny ven v listopadu, zpět v prosinci 3 dny', () => {
    const day = dayIndexOf({ year: 500, month: 11, day: 29 });
    const out = dispatchShipment(sender(), day, {
      bundle: bundle({ grainKg: 400 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: 'E',
      purpose: 'levy',
    });
    if (!out.ok) throw new Error(out.reason);
    const e = out.state.trade!.expeditions.at(-1)!;
    e.shipmentId = 's1';
    // klik 30. 11. – otočí se ráno 1. 12., šla 2 dny (29. a 30. 11.), zpět 3 dny
    const turned = turnExpeditionHome(out.state, day + 1, e.id);
    expect(turned).toMatchObject({ ok: true, turnedDay: day + 2, returnDay: day + 5 });
  });

  it('ven i zpět v zimě – zpět tolik dní, kolik šla ven', () => {
    const day = dayIndexOf({ year: 500, month: 12, day: 10 });
    const out = dispatchShipment(sender(), day, {
      bundle: bundle({ grainKg: 400 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: 'E',
      purpose: 'levy',
    });
    if (!out.ok) throw new Error(out.reason);
    const e = out.state.trade!.expeditions.at(-1)!;
    e.shipmentId = 's1';
    expect(turnExpeditionHome(out.state, day + 1, e.id)).toMatchObject({ returnDay: day + 4 });
  });
});

// Lidé otočené zásilky (a zásilky vrácené ze zaniklé vsi) se vrátí jako tíž lidé – s původními id,
// věkem, pohlavím, jménem a příbuzenstvím, ne jako noví příchozí.
describe('vrácená zásilka – tíž lidé', () => {
  function withPeople(): {
    state: VillageState;
    id: number;
    body: ShipmentBody;
    gone: Person[];
  } {
    const out = dispatchShipment(sender(), DAY, {
      bundle: bundle({ people: { families: 1, men: 1, women: 0 } }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: 'E',
      purpose: 'levy',
    });
    if (!out.ok) throw new Error(out.reason);
    const e = out.state.trade!.expeditions.at(-1)!;
    e.shipmentId = 's1';
    const gone = out.body.groups.flatMap((g) => g.people);
    return { state: out.state, id: e.id, body: out.body, gone };
  }
  const back = (body: ShipmentBody): ShipmentBody => ({
    ...body,
    fromName: 'Lhota',
    returned: true,
    turned: true,
  });

  it('id, věk, pohlaví, jméno i rodiče a manželé zůstanou; v rodokmenu nejsou odešlí', () => {
    const { state, body, gone } = withPeople();
    expect(gone.length).toBeGreaterThan(2);
    const s = structuredClone(state);
    receiveShipment(s, DAY + 4, back(body));
    for (const p of gone) {
      const home = s.people.find((x) => x.id === p.id);
      expect(home).toEqual({ ...p, dwellingId: home?.dwellingId });
    }
    expect(s.people).toHaveLength(sender().people.length);
    expect(s.nextId).toBe(state.nextId);
    const ids = new Set(gone.map((p) => p.id));
    expect((s.emigrants ?? []).some((e) => ids.has(e.id))).toBe(false);
    expect((s.ancestors ?? []).some((a) => ids.has(a.id))).toBe(false);
  });

  it('dopočet po kouscích: návrat otočené zásilky dá vcelku i po dnech totéž', () => {
    const { state, id, body } = withPeople();
    const turned = turnExpeditionHome(state, DAY + 1, id);
    if (!turned.ok) throw new Error(turned.reason);
    const event: VillageEvent = {
      id: 'e1',
      villageId: 'v',
      day: turned.returnDay,
      seq: 1,
      body: { kind: 'shipment', shipment: back(body) },
    };
    const run = (chunks: number[]): VillageState => {
      let s = turned.state;
      let day = DAY;
      for (const n of chunks) {
        s = advanceVillage(s, day + n, null, null, [event]);
        day += n;
      }
      return s;
    };
    const whole = run([8]);
    expect(run([1, 1, 1, 1, 1, 1, 1, 1])).toEqual(whole);
    expect(run([3, 5])).toEqual(whole);
    const ids = new Set(body.groups.flatMap((g) => g.people.map((p) => p.id)));
    expect(whole.people.filter((p) => ids.has(p.id))).toHaveLength(ids.size);
  });
});
