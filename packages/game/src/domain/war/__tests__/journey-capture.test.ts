import { describe, expect, it } from 'vitest';
import { houseStock } from '../../village/core/house-stores';
import { applyInboxDay } from '../../village/core/inbox';
import { fireDay } from '../../village/disasters/fire';
import { villageGoodStock } from '../../village/trade/trade';
import { churchStock } from '../../village/core/church-stores';
import type { Pos } from '../march-grid';
import type { StreamPoint } from '../../landscape';
import type { VillageState } from '../../village/types';
import { sameCell } from '../../village/people/world-grid';
import { MEADOW, TARGET_MAP } from './church-fixtures';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { flat, SUMMER } from './war-fixtures';
import { dist2 } from '../orders';
import { WAR } from '../rules-war';
import {
  buildingTarget,
  CELL,
  chunksAgree,
  churchTarget,
  enemyVillage,
  FAR,
  NEAR,
  party,
  presenceIn,
  run,
  worldOf,
} from './capture-fixtures';

/** Kousek od středu obydlí 2 (NEAR z fixtur je u dveří dvorce, 50 m dál) – do `WAR.burn.reachM`. */
const NEAR_HOUSE: Pos = { x: buildingTarget(2).pos.x + 3, z: buildingTarget(2).pos.z };

/** Břeh potoka 37 m východně od domu 2 (sloupec 22 mřížky mapy) – dům je za vodou. */
const BANK: Pos = { x: -600, z: 160 };

/** Svět s vsí `v`, v jehož mapě teče potok východně od domu 2 (`BANK` je na druhém břehu). */
function behindRiver(v: VillageState): CampaignWorld {
  const w = worldOf(v);
  const stream: StreamPoint[] = Array.from({ length: 128 }, (_, k) => ({
    x: 22,
    y: 127 - k,
    halfWidthLeft: 1,
    halfWidthRight: 1,
    level: 5 - k / 127,
    shallow: false,
    bankLeft: 0,
    bankRight: 0,
  }));
  const map: CampaignMap = { ...TARGET_MAP, landscape: { ...flat(), rivers: [stream] } };
  return { ...w, landscapeOf: (cell) => (sameCell(cell, CELL) ? map : MEADOW) };
}

/** Druhy událostí bez poplachu vsi (`threat-signal` – vojsko na mapě ho vyvolá vždy). */
const kindsOf = (events: readonly { body: { kind: string } }[]): string[] =>
  events.map((e) => e.body.kind).filter((k) => k !== 'threat-signal');

// Útok = probít se dovnitř, s Ctrl zapálit (plán Dobývání budov – Úloha 3; building-capture.md –
// Útok = probít se dovnitř, Zapálit): `mode: 'enter'` dojde ke dveřím a nic nenaloží ani nezapálí,
// `mode: 'burn'` zapálí bez plenění, bez `mode` starší bod jako dřív.
describe('Útok na dům – mode', () => {
  it('Útok na dům: po nájezdu dojdou ke dveřím, nic nenaloží ani nezapálí, útok skončí', () => {
    const r = run(
      worldOf(enemyVillage()),
      party(4, FAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
      80,
    );
    expect(kindsOf(r.events)).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(Math.sqrt(dist2(r.state.groups[0]!.pos, buildingTarget(2).pos))).toBeLessThanOrEqual(
      WAR.burn.reachM,
    );
  });

  it('Útok s Ctrl: muž u domu ho zapálí bez plenění – shoří i s osivem', () => {
    const v = enemyVillage();
    const r = run(
      worldOf(v),
      party(4, NEAR_HOUSE, { attack: buildingTarget(2, { mode: 'burn', raided: true }) }),
      5,
    );
    expect(kindsOf(r.events)).toEqual(['building-fire']);
    expect(r.events[0]!.body).toMatchObject({ dwellingId: 2, left: houseStock(v, r.state.day, 2) });
  });

  it('starší bod bez mode – vyplení a zapálí jako dnes', () => {
    const r = run(
      worldOf(enemyVillage()),
      party(4, NEAR_HOUSE, { attack: buildingTarget(2, { raided: true }) }),
      5,
    );
    expect(kindsOf(r.events)).toEqual(['house-plunder', 'building-fire']);
  });

  it('dům za potokem: bez Ctrl útok skončí bez události, s Ctrl zápalné šípy', () => {
    const w = (): CampaignWorld => behindRiver(enemyVillage());
    const walked = run(
      w(),
      party(4, BANK, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
      40,
    );
    expect(kindsOf(walked.events)).toEqual([]);
    expect(walked.state.parties[0]!.attack).toBeUndefined();
    const bowmen = party(4, BANK, { attack: buildingTarget(2, { mode: 'burn', raided: true }) });
    for (const m of bowmen.members) m.line = true;
    const lit = run(w(), bowmen, 200);
    expect(lit.state.burns?.[0]).toMatchObject({ dwellingId: 2, arrows: true });
  });

  it('Ctrl odečte už vzaté: shoří jen jídlo, které v domě zbylo', () => {
    const v = enemyVillage();
    const full = houseStock(v, SUMMER, 2);
    expect(full.grainKg).toBeGreaterThan(0);
    const start = party(4, NEAR_HOUSE, {
      attack: buildingTarget(2, { mode: 'burn', raided: true }),
    });
    // výprava už vzala všechno obilí vsi (vybavení se odečítá od první budovy v pořadí), ves o tom
    // ještě neví (zápis dne výpravy)
    start.taken = [{ villageId: 'knezice', day: start.day + 1, goods: { grain: 1e9 } }];
    const r = run(worldOf(v), start, 5);
    const body = r.events.find((e) => e.body.kind === 'building-fire')!.body as {
      left: { grainKg: number };
    };
    expect(body.left.grainKg).toBe(0);
  });
});

describe('Ctrl – shoří celé vybavení', () => {
  const nearOf = (id: number): Pos => ({
    x: buildingTarget(id).pos.x + 3,
    z: buildingTarget(id).pos.z,
  });
  const burnedOf = (id: number, taken?: boolean): unknown => {
    const start = party(4, nearOf(id), { attack: buildingTarget(id, { mode: 'burn' }) });
    if (taken) start.taken = [{ villageId: 'knezice', day: start.day + 1, goods: { coins: 5 } }];
    const r = run(worldOf(enemyVillage()), start, 5);
    return (r.events.find((e) => e.body.kind === 'building-fire')!.body as { burned?: unknown })
      .burned;
  };

  it('Ctrl – shoří i výrobky dílny a mince dvorce, bez už vzatého', () => {
    expect(burnedOf(5)).toEqual({ goods: { ironBars: 40 }, raw: { oreKg: 30 } });
    expect(burnedOf(1)).toEqual({ goods: { coins: 12, swords: 2 } });
    // mince, které výprava už vzala, podruhé neshoří
    expect(burnedOf(1, true)).toEqual({ goods: { coins: 7, swords: 2 } });
  });

  it('ves po požáru o výrobky dílny a mince dvorce přijde', () => {
    const v = enemyVillage();
    const iron = villageGoodStock(v, 'ironBars', SUMMER);
    applyInboxDay(v, SUMMER, [
      {
        id: 'a',
        villageId: 'knezice',
        day: SUMMER,
        seq: 0,
        body: {
          kind: 'building-fire',
          journeyId: 'j1',
          dwellingId: 5,
          burned: { goods: { ironBars: 40 }, raw: { oreKg: 30 } },
        },
      },
      {
        id: 'b',
        villageId: 'knezice',
        day: SUMMER,
        seq: 1,
        body: {
          kind: 'building-fire',
          journeyId: 'j1',
          dwellingId: 1,
          burned: { goods: { coins: 12, swords: 2 } },
        },
      },
    ]);
    expect(iron).toBeGreaterThan(0);
    // vybavení neubude hned – ubude při požáru (jednou, bez hašení celé)
    expect(villageGoodStock(v, 'ironBars', SUMMER)).toBe(iron);
    v.weatherSeed = 12345;
    fireDay(v, SUMMER, null, null, 0);
    expect(villageGoodStock(v, 'ironBars', SUMMER)).toBe(0);
    expect(villageGoodStock(v, 'coins', SUMMER)).toBe(0);
    expect(villageGoodStock(v, 'swords', SUMMER)).toBe(0);
  });
});

describe('Útok na kostel – mode', () => {
  it('prázdný kostel: Útok dojde ke dveřím a skončí; s Ctrl zapálí bez church-plunder', () => {
    const w = worldOf(enemyVillage());
    const entered = run(
      w,
      party(4, FAR, { attack: churchTarget({ mode: 'enter', way: 'door', raided: true }) }),
      300,
    );
    expect(kindsOf(entered.events)).toEqual([]);
    expect(entered.state.parties[0]!.attack).toBeUndefined();
    const bowmen = party(4, FAR, {
      attack: churchTarget({ mode: 'burn', way: 'roof', raided: true }),
    });
    for (const m of bowmen.members) m.line = true;
    const lit = run(w, bowmen, 200);
    expect(kindsOf(lit.events)).toEqual(['church-fire']);
    expect(lit.events.find((e) => e.body.kind === 'church-fire')!.body).toMatchObject({
      left: churchStock(enemyVillage(), lit.state.day, 50),
    });
  });

  it('prázdný kostel, Útok bez Ctrl: skupina skončí u dveří', () => {
    const r = run(
      worldOf(enemyVillage()),
      party(4, FAR, { attack: churchTarget({ mode: 'enter', way: 'door', raided: true }) }),
      300,
    );
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('kostel s lidmi: vyrazí dveře, boj u dveří, po výhře útok skončí bez kořisti a ohně', () => {
    const w = worldOf(enemyVillage(), {
      facts: [presenceIn({ kind: 'church', churchId: 50 }, 'h-knezice', 1)],
    });
    const r = run(
      w,
      party(4, NEAR, { attack: churchTarget({ mode: 'enter', way: 'door', raided: true }) }),
      400,
    );
    expect(r.state.churches?.[0]).toMatchObject({ doorBroken: true });
    expect(kindsOf(r.events).filter((k) => k === 'church-plunder' || k === 'church-fire')).toEqual(
      [],
    );
  });
});

describe('Útok – určitost kroku', () => {
  it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () => {
    const start = party(4, FAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) });
    expect(chunksAgree(() => worldOf(enemyVillage()), start, 280)).toBe(true);
    const burn = party(4, FAR, { attack: buildingTarget(2, { mode: 'burn', raided: true }) });
    expect(chunksAgree(() => worldOf(enemyVillage()), burn, 280)).toBe(true);
  });
});
