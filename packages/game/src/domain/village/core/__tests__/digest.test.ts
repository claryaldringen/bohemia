import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { domainFoodReadyYear, villageFoodBalance } from '../../../vassalage/domain-food';
import { foundVillage } from '../actions';
import { VILLAGE_DIGEST_VERSION, isCurrentDigest, villageDigest } from '../digest';
import { joinMarket, marketDay, marketResultRef } from '../../trade/market';
import { departMarket } from '../../trade/market-trip';
import { trailExitsOf } from '../../trade/trail-exits';
import { D, homeVillage, marketVillage, report } from '../../trade/__tests__/market-fixtures';
import type { FarmSeason, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Souhrn vsi – pole jídla domény (hillfort.md – Jídlo domény; plán hradiště Ú6).

const SEP_15 = dayIndexOf({ year: 600, month: 9, day: 15 });
const AUG_1 = dayIndexOf({ year: 600, month: 8, day: 1 });

function village(day: number): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.lastDay = day;
  return s;
}

function threshingPlan(startDay: number): FarmSeason {
  return { startDay, crops: [] } as unknown as FarmSeason;
}

describe('villageDigest – jídlo domény', () => {
  it('nese verzi 4', () => {
    expect(VILLAGE_DIGEST_VERSION).toBe(4);
    expect(isCurrentDigest(villageDigest(village(SEP_15)))).toBe(true);
    expect(isCurrentDigest({ v: 3 })).toBe(false);
  });

  it('ves po výmlatu má domainReadyYear = rok', () => {
    const s = village(SEP_15);
    s.threshingSeason = threshingPlan(SEP_15 - 20);
    s.sheaves = { grainKg: 0, legumesKg: 0 };
    expect(villageDigest(s).domainReadyYear).toBe(600);
  });

  it('ves před žněmi nebo se snopy má domainReadyYear null', () => {
    expect(villageDigest(village(AUG_1)).domainReadyYear).toBeNull();
    const s = village(SEP_15);
    s.threshingSeason = threshingPlan(SEP_15 - 20);
    s.sheaves = { grainKg: 500, legumesKg: 0 };
    expect(villageDigest(s).domainReadyYear).toBeNull();
  });

  it('food je villageFoodBalance a domainReadyYear doména', () => {
    const s = village(SEP_15);
    const digest = villageDigest(s);
    expect(digest.food).toEqual(villageFoodBalance(s, s.lastDay));
    expect(digest.domainReadyYear).toBe(domainFoodReadyYear(s, s.lastDay));
  });

  it('ves bez lidí má food null', () => {
    const s = village(SEP_15);
    s.people = [];
    expect(villageDigest(s).food).toBeNull();
  });
});

describe('villageDigest – výstupy zemských stezek (plán 2026-11-16-dense-forest – Rozhodnutí 13)', () => {
  it('souhrn nese `trailExitsOf(stav)`; ves bez stezek []', () => {
    const plain = village(SEP_15);
    expect(villageDigest(plain).trailExits).toEqual([]);
    const s = village(SEP_15);
    s.roads = {
      nextId: 2,
      roads: [
        {
          id: 1,
          points: [
            { x: 0, z: 0 },
            { x: 940, z: 12 },
          ],
          bornDay: 0,
          grade: 'improved',
          traffic: [],
          spots: [],
        },
      ],
      trees: [],
      labor: { from: 0, days: 0, shares: [] },
    };
    s.trails = [
      {
        id: 1,
        direction: 'E',
        pieces: [{ roadId: 1, grade: 'improved', manDays: 1 }],
        lengthM: 940,
        startedDay: SEP_15 - 30,
        builtDay: SEP_15 - 3,
      },
    ];
    const exits = villageDigest(s).trailExits;
    expect(exits).toHaveLength(1);
    expect(exits).toEqual(trailExitsOf(s));
  });
});

describe('villageDigest – výpravy, které ves ještě řeší (markets.md – Rozhodnutí plánu 4, bod 10)', () => {
  it('vlastní výprava od odeslání do výsledku – i s příjezdem, který v odchozí schránce jen zůstal', () => {
    const home = homeVillage();
    expect(villageDigest(home).openTrips).toEqual([]);
    const sent = departMarket(
      home,
      D,
      { give: { grain: 600 }, wants: { cows: 1 }, stayDays: 1 },
      {
        villageId: 'm',
        name: 'Lhota',
        cells: 1,
        firstStep: 'E',
        homeVillageId: 'h',
        homeName: 'Vlkov',
      },
    );
    if (!sent.ok) throw new Error(sent.reason);
    const { state, trip } = sent;
    expect(trip.key).toBe('market:h:1');
    // příjezd v odchozí schránce i výprava bez výsledku – jednou
    expect(villageDigest(state).openTrips).toEqual([trip.key]);
    const waiting = { ...state };
    delete waiting.outbox;
    expect(villageDigest(waiting).openTrips).toEqual([trip.key]);
    // výsledek přišel, příjezd v odchozí schránce zůstal (pád mezi zápisem a smazáním)
    const back: VillageState = { ...state, trade: { ...state.trade!, expeditions: [] } };
    expect(villageDigest(back).openTrips).toEqual([trip.key]);
    delete back.outbox;
    expect(villageDigest(back).openTrips).toEqual([]);
  });

  it('cizí výprava až s výsledkem v odchozí schránce; zprávy bez nákladu a výprava pro zboží ne', () => {
    const host = marketVillage(0);
    joinMarket(host, D, {
      key: 'market:h:7',
      fromVillageId: 'h',
      fromName: 'Vlkov',
      stayDays: 1,
      travelDays: 0,
      goods: {},
      horses: [],
      wants: {},
      report,
    });
    expect(villageDigest(host).openTrips).toEqual([]);
    marketDay(host, D);
    expect(host.outbox!.map((mail) => mail.ref)).toEqual([marketResultRef('market:h:7')]);
    expect(villageDigest(host).openTrips).toEqual(['market:h:7']);
    host.outbox = [
      {
        villageId: 'h',
        day: D + 1,
        ref: 'order:m:h:tools:1',
        body: {
          kind: 'order-ready',
          ready: { villageId: 'm', name: 'Lhota', good: 'tools', amount: 5 },
        },
      },
    ];
    expect(villageDigest(host).openTrips).toEqual([]);
  });
});

describe('villageDigest – fakta mapy pro karavany', () => {
  it('ves bez stezky kostry nemá caravanFacts (souhrn beze změny)', () => {
    const digest = villageDigest(village(SEP_15));
    expect('caravanFacts' in digest).toBe(false);
    expect(digest.v).toBe(VILLAGE_DIGEST_VERSION);
  });

  it('ves s hotovou stezkou nese poměr času pěšky, délku stezky přes mapu a fordBridges false', () => {
    const s = village(SEP_15);
    s.roads = {
      roads: [
        {
          id: 1,
          points: [
            { x: 0, z: 0 },
            { x: 100, z: 0 },
          ],
          bornDay: 0,
          grade: 'wagon',
          traffic: [],
          spots: [],
        },
      ],
    } as unknown as VillageState['roads'];
    s.trails = [
      {
        id: 2,
        direction: 'E',
        pieces: [{ roadId: 1, grade: 'improved', manDays: 0 }],
        lengthM: 100,
        startedDay: 0,
        builtDay: 0,
      },
    ];
    // karavana jede tempem výprav (markets.md – Dálkové karavany, Tempo výprav): poměr pěšky –
    // vozová cesta 1,7 proti vyšlapané 1,5 (dřív vozy 591); délka přes mapu 2 × stezka ke kraji
    expect(villageDigest(s).caravanFacts).toEqual({
      milliDays: Math.round((1000 * 1.5) / 1.7),
      fordBridges: false,
      trailM: 200,
    });
  });
});

describe('villageDigest – mor pro svět karavan (plán nákaz, Úloha 6)', () => {
  it('ves bez moru pole nemá; s nemocnou nebo nakaženou domácností plague, bez nich ne', () => {
    const s = village(SEP_15);
    expect('plague' in villageDigest(s)).toBe(false);
    s.plague = { since: SEP_15, source: 'caravan', sick: { 3: SEP_15 + 15 }, done: [], dead: 0 };
    expect(villageDigest(s).plague).toBe(true);
    expect(villageDigest(s).v).toBe(VILLAGE_DIGEST_VERSION);
    s.plague = { ...s.plague, sick: {}, done: [3] };
    expect('plague' in villageDigest(s)).toBe(false);
  });
});

describe('villageDigest – vyúčtování kupců karavan (plán kupecké ekonomiky, Úloha 2a)', () => {
  it('souhrn nese caravanLedger stavu; bez něj pole nemá a verze tvaru se nemění', () => {
    const s = village(SEP_15);
    expect('caravanLedger' in villageDigest(s)).toBe(false);
    s.caravanLedger = [
      {
        key: 'caravan:600:1',
        day: SEP_15,
        coins: 3,
        bought: { honey: 20 },
        paid: { honey: 2 },
        cargo: {},
      },
    ];
    expect(villageDigest(s).caravanLedger).toEqual(s.caravanLedger);
    expect(villageDigest(s).v).toBe(VILLAGE_DIGEST_VERSION);
  });
});

describe('villageDigest – odkud ves vzešla (plán rodokmenu, Úloha 2)', () => {
  it('souhrn nese mateřskou ves a vsi přesunů mužů rodu (unikátní, v pořadí); bez nich pole nemá', () => {
    const s = village(SEP_15);
    const plain = villageDigest(s);
    expect('foundedFrom' in plain).toBe(false);
    expect('lineFrom' in plain).toBe(false);
    s.foundedFrom = { villageId: 'mother', firstId: 40 };
    s.lineMoves = [
      { fromVillageId: 'b', fromPersonId: 3, personId: 50, day: SEP_15 - 9 },
      { fromVillageId: 'a', fromPersonId: 4, personId: 51, day: SEP_15 - 5 },
      { fromVillageId: 'b', fromPersonId: 7, personId: 52, day: SEP_15 - 1 },
    ];
    const digest = villageDigest(s);
    expect(digest.foundedFrom).toEqual({ villageId: 'mother', firstId: 40 });
    expect(digest.lineFrom).toEqual(['b', 'a']);
    expect(digest.v).toBe(VILLAGE_DIGEST_VERSION);
  });
});
