import { describe, expect, it } from 'vitest';
import type { JourneyIntent, JourneyRecruit, JourneyState } from '../journey-types';
import { journeyFinished, stepJourney } from '../journey';
import { addFetch, newFetchJourney, pickFetchCrew } from '../journey-fetch';
import { strandedIntents } from '../journey-stranded';
import type { TickOut } from '../tick-context';
import { msOfTick } from '../ticks';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { CraftRaw, TradeGoods } from '../../village/types';
import {
  after,
  CELL,
  chunksAgree,
  enemyVillage,
  NEAR,
  presenceIn,
  run,
  worldOf,
} from './capture-fixtures';
import { LAUNCH, SUMMER, world as clock } from './war-fixtures';

// Výprava pro věci z vlastní vsi (plán Dobývání budov – Úloha 8; building-capture.md – Vybavení
// budovy, cesta 2): skupina na mapě jako posel – lidé a vozy z vlastní vsi dojdou k dvorci cílové vsi,
// naloží vybrané, kolik je k dispozici a unese, a jdou domů. Hráč ji neřídí, jde ji napadnout.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const TO = { villageId: 'knezice', name: 'Kněžice', cell: CELL, pos: { ...NEAR } };

function recruits(men: number, from = 1): JourneyRecruit[] {
  return Array.from({ length: men }, (_, i) => ({
    ref: { villageId: 'lhota', personId: from + i },
    lord: false,
    strength: 1,
    fight: 50,
    foodKg: 5,
    bornDay: SUMMER - 30 * 365,
  }));
}

const loads = (n: number): { cartId: number; kind: 'four-wheel'; foodKg: number }[] =>
  Array.from({ length: n }, (_, i) => ({ cartId: i + 1, kind: 'four-wheel', foodKg: 0 }));

/** Výprava `j1` jen s výpravou pro věci – vyrazí v taktu `LAUNCH`. */
function fetchJourney(o: {
  wants: TradeGoods;
  raw?: CraftRaw;
  carts: number;
  men: number;
}): JourneyState {
  return newFetchJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h-lhota',
      home: HOME,
      startMs: msOfTick(LAUNCH, clock),
    },
    {
      recruits: recruits(o.men),
      carts: loads(o.carts),
      to: TO,
      wants: o.wants,
      ...(o.raw ? { raw: o.raw } : {}),
    },
    clock,
  );
}

/** Co výprava odvezla (ne co lidé cestou snědli – `eaten`). */
const takenKinds = (r: ReturnType<typeof run>): string[] =>
  r.events.flatMap((e) =>
    e.body.kind === 'building-taken' && e.body.eaten !== true ? [e.body.kind] : [],
  );

/** Zboží, které výprava přivezla domů (kořist ve zprávě o návratu). */
const brought = (r: ReturnType<typeof run>): TradeGoods => {
  for (const e of r.events)
    if (e.body.kind === 'campaign-return') return e.body.result.loot?.goods ?? {};
  return {};
};

describe('Výprava pro věci', () => {
  it('dojde na mapu, naloží vybrané, kolik je k dispozici a unese, a jde domů', () => {
    const r = run(
      worldOf(enemyVillage()),
      fetchJourney({ wants: { coins: 12, ironBars: 40 }, carts: 1, men: 2 }),
      6000,
      50,
    );
    expect(takenKinds(r)).toEqual(['building-taken', 'building-taken']);
    expect(journeyFinished(r.state)).toBe(true);
    expect(brought(r)).toEqual({ coins: 12, ironBars: 40 });
  });

  it('ves mezitím v míru – vrátí se prázdná', () => {
    const r = run(
      worldOf(enemyVillage(), { peace: true }),
      fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 }),
      6000,
      50,
    );
    expect(takenKinds(r)).toEqual([]);
    expect(journeyFinished(r.state)).toBe(true);
  });

  it('budovy s cizími lidmi se nepočítají', () => {
    const w = worldOf(enemyVillage(), {
      facts: [presenceIn({ kind: 'dwelling', dwellingId: 1 }, 'h-knezice')],
    });
    const r = run(w, fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 }), 6000, 50);
    expect(brought(r).coins ?? 0).toBe(0);
    expect(journeyFinished(r.state)).toBe(true);
  });

  it('hráč ji neřídí – rozkaz Jdi se na ni nevztahuje', () => {
    const s = fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 });
    const goal = structuredClone(s.groups[0]!.goal);
    expect(goal).not.toBeNull();
    const intent: JourneyIntent = {
      tick: s.tick + 1,
      seq: 1,
      byPlayer: 'p1',
      body: { kind: 'order', order: { kind: 'go', pos: { x: 0, z: 0 } } },
    };
    const step = stepJourney(s, s.tick + 5, [intent], worldOf(enemyVillage()));
    expect(step.state.groups[0]!.goal).toEqual(goal);
  });

  it('napadená výprava nic nenaloží a po boji jde domů', () => {
    const s = fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 });
    s.parties[0]!.engaged = { journeyId: 'jx', partyId: 0, side: 'defender' } as never;
    const r = run(worldOf(enemyVillage()), s, 100, 50);
    expect(takenKinds(r)).toEqual([]);
    expect(r.state.parties[0]!.fetch?.loaded).toBe(true);
  });

  it('do běžící výpravy přijde záměrem fetch jako nová skupina s vozy', () => {
    const base = fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 });
    addFetch(
      base,
      {
        kind: 'fetch',
        recruits: recruits(2, 5),
        carts: [{ cartId: 9, kind: 'two-wheel', foodKg: 0 }],
        to: TO,
        wants: { ironBars: 40 },
      },
      { events: [], notices: [] } as TickOut,
    );
    expect(base.parties).toHaveLength(2);
    expect(base.parties[1]!.fetch).toMatchObject({ wants: { ironBars: 40 } });
    expect(base.members.filter((m) => m.group === base.groups[1]!.id)).toHaveLength(2);
    expect(base.carts?.map((c) => c.cartId)).toEqual([9]);
    expect(base.groups[1]!.goal).not.toBeNull();
  });

  it('záměr jen s lidmi, kteří už ve výpravě jsou, vrátí vsi vozy', () => {
    const base = fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 });
    const out = { events: [], notices: [] } as TickOut;
    addFetch(
      base,
      {
        kind: 'fetch',
        recruits: recruits(1, 1),
        carts: [{ cartId: 9, kind: 'two-wheel', foodKg: 0 }],
        to: TO,
        wants: { ironBars: 40 },
      },
      out,
    );
    expect(base.parties).toHaveLength(1);
    expect(base.carts ?? []).toEqual([]);
    expect(out.events.map((e) => e.body)).toMatchObject([
      { kind: 'away-ends', refId: 'j1', cartIds: [9] },
    ]);
    expect(out.events[0]!.villageId).toBe('lhota');
  });

  it('co se nevejde, zůstane v budově – naloží jen do nosnosti', () => {
    const w = worldOf(enemyVillage());
    // jeden muž bez vozu unese jen 25 kg (`WAR.carryKg.man`): hřivny váží víc
    const r = run(w, fetchJourney({ wants: { ironBars: 40 }, carts: 0, men: 1 }), 6000, 50);
    const got = brought(r).ironBars ?? 0;
    expect(got).toBeGreaterThan(0);
    expect(got).toBeLessThan(40);
    const taken = r.events.filter((e) => e.body.kind === 'building-taken' && e.body.eaten !== true);
    const left = after(enemyVillage(), r.events, Math.max(...taken.map((e) => e.day)));
    expect(left.crafts?.ironBarsKg).toBeCloseTo(40 - got, 5);
  });

  it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () =>
    expect(
      chunksAgree(
        () => worldOf(enemyVillage()),
        fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 }),
        1600,
      ),
    ).toBe(true));
});

describe('Výprava pro věci – záměr po konci výpravy', () => {
  it('lidé a vozy záměru se vrátí domů s away-ends', () => {
    const s = fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 });
    const intent: JourneyIntent = {
      tick: s.tick,
      seq: 3,
      byPlayer: 'p1',
      body: {
        kind: 'fetch',
        recruits: recruits(2, 5),
        carts: loads(1),
        to: TO,
        wants: { coins: 1 },
      },
    };
    const out = { events: [], notices: [] } as TickOut;
    strandedIntents(s, [intent], s.tick, out);
    expect(out.events.map((e) => e.body)).toMatchObject([
      { kind: 'away-ends', personIds: [5, 6], cartIds: [1] },
    ]);
  });
});

describe('pickFetchCrew', () => {
  const state = (): ReturnType<typeof village> =>
    village(
      [1, 2, 3, 4].map((id) => kin({ id, age: 20 + id, sex: 'male' }, SUMMER)),
      undefined,
      { lastDay: SUMMER },
    );

  it('vezme n lidí v pořadí pickMessenger bez čísel taken', () => {
    const crew = pickFetchCrew(state(), SUMMER, 'lhota', 2, new Set([1]));
    expect(crew).not.toBeNull();
    expect(crew).toHaveLength(2);
    expect(crew!.map((r) => r.ref.personId)).not.toContain(1);
    expect(crew!.every((r) => r.horseId === undefined)).toBe(true);
  });

  it('nestačí-li lidé, vrátí null', () => {
    expect(pickFetchCrew(state(), SUMMER, 'lhota', 9, new Set())).toBeNull();
  });
});
