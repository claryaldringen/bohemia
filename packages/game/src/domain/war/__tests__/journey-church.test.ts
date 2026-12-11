import { describe, expect, it } from 'vitest';
import { churchStock } from '../../village/core/church-stores';
import type { NewVillageEvent } from '../../village/core/inbox';
import { CARTS } from '../../village/rules';
import type { CampaignAttack, CampaignMap, CampaignWorld } from '../campaign-types';
import type { TickOut } from '../campaign-tick';
import { stepJourney } from '../journey';
import { lootHome } from '../journey-raid';
import type { BuildingTarget, JourneyIntent, JourneyState } from '../journey-types';
import { dist2 } from '../orders';
import { WAR } from '../rules-war';
import { flat, LAUNCH, SUMMER } from './campaign-fixtures';
import {
  bodiesOf,
  CELL,
  CHURCH,
  EAST,
  FAR,
  held,
  HOUSE,
  knezice,
  lootOf,
  NAVE,
  ofKind,
  RAIDED,
  river,
  run,
  T,
  TARGET_MAP,
  worldOf,
  type Run,
} from './church-fixtures';

// Útok na kostel (groups.md – řádky 55–56; plán 2026-12-10-church-attack – Rozhodnutí plánu 1–3,
// 10; Úloha 4): napřed nájezd na ves kostela (jako dům – řádek 58), po vyhraném boji muž, který
// dojde ke dveřím prázdného kostela, naráz odnese svíčky a víno (každý do 25 kg u sebe, zbytek vozy),
// pak střelec v dostřelu zapálí šindelovou střechu zápalnými šípy (`church-fire` s tím, co v kostele
// zůstalo). Bez lesa na žebřík a bez střelce útok po plenění skončí (žebřík – Úloha 5,
// `journey-church-ladder.test.ts`). Vosk váží v nosnosti, nejí se a doma přibude k vosku vsi.
describe('Útok na kostel je nájezd na ves (Rozhodnutí plánu 1)', () => {
  it('skupina dojde ke kostelu a otevře nájezd na jeho ves – cíl zůstává kostel, válka jednou', () => {
    const attack: JourneyIntent = {
      tick: LAUNCH + 1,
      seq: 1,
      byPlayer: 'p1',
      body: { kind: 'attack', target: T },
    };
    const world = worldOf(knezice());
    let state = held({ at: FAR }, null);
    const events: NewVillageEvent[] = [];
    const attacks: CampaignAttack[] = [];
    // do konce nájezdu: cíl zůstává kostel, nic se neplení ani nezapaluje
    for (let i = 0; i < 3000 && !events.some((e) => e.body.kind === 'raid-result'); i++) {
      expect(state.parties[0]!.attack ?? T).toEqual(T);
      const step = stepJourney(state, state.tick + 1, [attack], world);
      events.push(...step.villageEvents);
      attacks.push(...(step.attacks ?? []));
      state = step.state;
    }
    expect(events.filter((e) => e.body.kind.startsWith('church-'))).toEqual([]);
    expect(events.find((e) => e.body.kind === 'raid-result')?.villageId).toBe('knezice');
    expect(attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: expect.any(Number) },
    ]);
    // po vyhraném boji zůstane cíl kostel s `raided`, pak ho vyplení – válka se nepočítá znovu
    expect(state.parties[0]!.attack).toEqual(RAIDED);
    expect(state.churches).toBeUndefined();
    const won = run(world, state, 600, 1, [attack]);
    expect(won.attacks).toEqual([]);
    expect(ofKind(won, 'church-plunder')).toHaveLength(1);
    // bez lesa na žebřík a bez střelce nikdo střechu nezapálí (Úloha 5)
    expect(ofKind(won, 'church-fire')).toEqual([]);
    expect(won.state.parties[0]!.attack).toBeUndefined();
  });
});

describe('prázdný kostel po vyhraném nájezdu – svíčky a víno (Rozhodnutí plánu 2)', () => {
  it('muž u dveří naráz odnese svíčky a víno; ves o ně přijde; vosk i víno v kořisti', () => {
    const v = knezice();
    const stock = churchStock(v, SUMMER, 50);
    expect(stock.waxKg).toBeGreaterThan(0);
    expect(stock.wineL).toBeGreaterThan(0);
    const r = run(worldOf(v), held(), 1);
    expect(ofKind(r, 'church-plunder').map((e) => [e.day, e.body])).toEqual([
      [
        r.state.day + 1,
        {
          kind: 'church-plunder',
          journeyId: 'j1',
          churchId: 50,
          waxKg: expect.closeTo(stock.waxKg, 9),
          wineL: expect.closeTo(stock.wineL, 9),
        },
      ],
    ]);
    expect(lootOf(r.state)).toBeCloseTo(stock.waxKg + stock.wineL, 9);
    expect(r.state.lootFood).toEqual({
      grainKg: 0,
      legumesKg: 0,
      meatKg: 0,
      cheeseKg: 0,
      wineL: expect.closeTo(stock.wineL, 9),
      waxKg: expect.closeTo(stock.waxKg, 9),
    });
    expect(r.state.churches).toEqual([
      { villageId: 'knezice', churchId: 50, plundered: true, left: { waxKg: 0, wineL: 0 } },
    ]);
  });

  it('25 kg si každý nechá u sebe (i s jídlem), zbytek na vůz; co nepoberou, zůstane', () => {
    const v = knezice(3, 3000);
    const stock = churchStock(v, SUMMER, 50);
    // 4 muži nesou po 24 kg jídla – unesou po 1 kg; vůz s místem vezme zbytek
    const s = held({ foodKg: 24 });
    s.carts = [{ cartId: 1, kind: 'two-wheel', group: s.groups[0]!.id, foodKg: 0 }];
    const r = run(worldOf(v), s, 1);
    expect(lootOf(r.state)).toBeCloseTo(4, 9);
    const all = stock.waxKg + stock.wineL;
    expect(all).toBeLessThan(4 + CARTS.loadKg['two-wheel']);
    expect(r.state.carts![0]!.lootKg).toBeCloseTo(all - 4, 9);
    // bez vozu a s plnýma rukama – co nepoberou, zůstane v kostele a shoří se střechou
    const full = held({ foodKg: WAR.carryKg.man - 1 });
    const f = run(worldOf(v), full, 1);
    const part = 4 / all;
    expect(f.state.churches![0]!.left!.waxKg).toBeCloseTo(stock.waxKg * (1 - part), 9);
    expect(f.state.churches![0]!.left!.wineL).toBeCloseTo(stock.wineL * (1 - part), 9);
  });

  it('kostel bez kněze nic nedrží – žádné plenění, nic v kořisti', () => {
    const v = knezice();
    v.churches = [{ ...CHURCH, priestId: 99 }];
    const r = run(worldOf(v), held(), 1);
    expect(ofKind(r, 'church-plunder')).toEqual([]);
    expect(r.state.lootFood).toBeUndefined();
    expect(r.state.churches).toEqual([
      { villageId: 'knezice', churchId: 50, plundered: true, left: { waxKg: 0, wineL: 0 } },
    ]);
  });

  it('ranění a zajatci neplení; napadená skupina stojí', () => {
    const v = knezice();
    const weak = held({ men: 2 });
    weak.members[0]!.wounded = true;
    weak.members[1]!.captive = { captorVillageId: 'lhota' } as NonNullable<
      JourneyState['members'][number]['captive']
    >;
    const w = run(worldOf(v), weak, 1);
    expect(ofKind(w, 'church-plunder')).toEqual([]);
    expect(w.state.parties[0]!.attack).toEqual(RAIDED);
    const engaged = held();
    engaged.parties[0]!.engaged = { journeyId: 'j2', fightId: 1 };
    const e = run(worldOf(v), engaged, 1);
    expect(ofKind(e, 'church-plunder')).toEqual([]);
    expect(e.state.churches).toBeUndefined();
  });
});

describe('zápalné šípy na střechu kostela (Rozhodnutí plánu 3)', () => {
  it('po plenění jde střelec do dostřelu a střecha hned chytne – shoří bez svíček a vína', () => {
    const v = knezice();
    const r = run(worldOf(v), held({ line: [1] }), 400);
    expect(ofKind(r, 'church-plunder')).toHaveLength(1);
    // luk střílí od 3 m (archery.md – Rozhodnutí 3): střelec je v dostřelu už po prvním taktu
    expect(r.firedTick).toBeGreaterThanOrEqual(LAUNCH + 1);
    const [fire] = ofKind(r, 'church-fire');
    expect(fire!.villageId).toBe('knezice');
    expect(fire!.body).toEqual({
      kind: 'church-fire',
      journeyId: 'j1',
      churchId: 50,
      left: { waxKg: 0, wineL: 0 },
    });
    expect(r.state.churches).toEqual([
      {
        villageId: 'knezice',
        churchId: 50,
        plundered: true,
        left: { waxKg: 0, wineL: 0 },
        litDay: fire!.day - 1,
        arrows: true,
        at: { cell: CELL, door: T.pos, roof: NAVE },
      },
    ]);
    // střelec stojí v dostřelu od středu lodi
    const archer = r.state.groups.find((g) => g.id === r.state.members[0]!.group)!;
    const d = Math.sqrt(dist2(archer.pos, NAVE));
    expect(d).toBeGreaterThanOrEqual(WAR.combat.bowMinM - 1e-9);
    expect(d).toBeLessThanOrEqual(WAR.combat.bowMaxM + 1e-9);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('kostel za vodou: šípy bez plenění – shoří se všemi svíčkami a vínem', () => {
    const v = knezice();
    const stock = churchStock(v, SUMMER, 50);
    const map: CampaignMap = {
      landscape: { ...flat(), rivers: [river()] },
      obstacles: null,
      villageIds: ['knezice'],
    };
    const r = run(worldOf(v, map), held({ at: EAST, line: [1] }), 400);
    expect(ofKind(r, 'church-plunder')).toEqual([]);
    expect(bodiesOf(r, 'church-fire')).toEqual([
      {
        kind: 'church-fire',
        journeyId: 'j1',
        churchId: 50,
        left: { waxKg: expect.closeTo(stock.waxKg, 9), wineL: expect.closeTo(stock.wineL, 9) },
      },
    ]);
    expect(r.state.churches).toEqual([
      expect.objectContaining({ villageId: 'knezice', churchId: 50, arrows: true }),
    ]);
    expect(r.state.churches![0]!.plundered).toBeUndefined();
    expect(lootOf(r.state)).toBe(0);
  });

  it('bez lesa a bez střelce útok po plenění skončí – raněný muž rodu nestřílí', () => {
    const v = knezice();
    const none = run(worldOf(v), held(), 400);
    expect(ofKind(none, 'church-plunder')).toHaveLength(1);
    expect(ofKind(none, 'church-fire')).toEqual([]);
    expect(none.state.parties[0]!.attack).toBeUndefined();
    const hurt = held({ line: [1] });
    hurt.members[0]!.wounded = true;
    const h = run(worldOf(v), hurt, 400);
    expect(ofKind(h, 'church-fire')).toEqual([]);
    expect(h.state.parties[0]!.attack).toBeUndefined();
  });
});

describe('kostel nebo ves zanikne – útok skončí bez události (Review Focus 4)', () => {
  const quiet = (world: CampaignWorld, s = held({ line: [1] })): Run => {
    const r = run(world, s, 1);
    expect(r.events.filter((e) => e.body.kind.startsWith('church-'))).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
    return r;
  };

  it('vyhořelý kostel, kostel, který nestojí, a zaniklá ves', () => {
    const burned = knezice();
    burned.churches = [{ ...CHURCH, roofBurnedDay: SUMMER - 1 }];
    expect(quiet(worldOf(burned)).state.churches).toBeUndefined();
    const gone = knezice();
    gone.churches = [];
    quiet(worldOf(gone));
    quiet(worldOf(knezice(), { ...TARGET_MAP, villageIds: [] }));
  });

  it('střechu už zapálila druhá skupina výpravy – útok skončí', () => {
    const s = held({ line: [1] });
    s.churches = [{ villageId: 'knezice', churchId: 50, litDay: s.day }];
    const r = quiet(worldOf(knezice()), s);
    expect(r.state.churches).toEqual([{ villageId: 'knezice', churchId: 50, litDay: s.day }]);
  });
});

describe('vcelku = po kouscích (Review Focus 3)', () => {
  it('cesta ke dveřím, plenění a šípy: tytéž události a týž takt zapálení (1 / 7 / 40)', () => {
    const world = worldOf(knezice());
    const from = held({ at: FAR, line: [1] });
    const whole = run(world, structuredClone(from), 600, 600);
    expect(ofKind(whole, 'church-plunder')).toHaveLength(1);
    expect(ofKind(whole, 'church-fire')).toHaveLength(1);
    const one = run(world, structuredClone(from), 600, 1);
    expect(one.firedTick).toBeGreaterThan(LAUNCH + 1);
    for (const chunk of [1, 7, 40]) {
      const r = run(world, structuredClone(from), 600, chunk);
      expect(r.state).toEqual(whole.state);
      expect(r.events).toEqual(whole.events);
    }
  });
});

describe('vosk z kořisti (Rozhodnutí plánu 10)', () => {
  it('vosk se nejí – hladoví jedí víno z kořisti, vosk zůstane', () => {
    const world = worldOf(knezice());
    // bez jídla: po plenění jedí z kořisti
    const r = run(world, held({ foodKg: 0 }), 1);
    const wax = r.state.lootFood!.waxKg!;
    const wine = r.state.lootFood!.wineL!;
    const later = run(world, r.state, 800);
    expect(later.state.day).toBeGreaterThan(r.state.day);
    expect(later.state.lootFood!.waxKg).toBeCloseTo(wax, 9);
    expect(later.state.lootFood!.wineL!).toBeLessThan(wine);
    // kg u lidí = kořist podle druhů (vosk v nosnosti zůstal)
    const mix = later.state.lootFood!;
    expect(lootOf(later.state)).toBeCloseTo(mix.wineL! + mix.waxKg!, 9);
  });

  it('doma: vosk jde do campaign-return se zbytkem kořisti', () => {
    const s = held();
    s.lootFood = { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 10, waxKg: 2 };
    s.members[0]!.lootKg = 12;
    const out: TickOut = { events: [], notices: [] };
    lootHome(s, s.groups[0]!, [s.members[0]!], 0, false, out);
    expect(out.events.map((e) => e.body)).toEqual([
      expect.objectContaining({
        kind: 'campaign-return',
        result: expect.objectContaining({
          loot: expect.objectContaining({ wineL: 10, waxKg: 2 }),
        }),
      }),
    ]);
    expect(s.lootFood).toBeUndefined();
  });
});

describe('starší bod a Útok na dům beze změny (Review Focus 5)', () => {
  it('Útok na dům nezaloží záznam kostelů; kořist domu bez vosku', () => {
    const house: BuildingTarget = {
      kind: 'building',
      villageId: 'knezice',
      dwellingId: 7,
      houseId: 'h2',
      cell: CELL,
      pos: { x: HOUSE.position.x, z: HOUSE.position.z },
      raided: true,
    };
    const s = held({ at: { x: house.pos.x - 5, z: house.pos.z } }, null);
    s.parties[0]!.attack = house;
    const r = run(worldOf(knezice()), s, 1);
    expect(ofKind(r, 'building-fire')).toHaveLength(1);
    expect(r.state.churches).toBeUndefined();
    expect(r.state.lootFood?.waxKg).toBeUndefined();
  });
});
