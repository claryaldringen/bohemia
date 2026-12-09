import { describe, expect, it } from 'vitest';
import { TOTAL_GAME_DAYS } from '../../domain/calendar';
import {
  marketArrivalRef,
  marketResultRef,
  type ChronicleEvent,
  type MarketOrder,
  type VillageState,
} from '../../domain/village';
import { D } from '../../domain/village/trade/__tests__/market-fixtures';
import type { TidingFact } from '../../domain/world/tidings';
import type { CaravanRaidTrace } from '../caravan-raids';
import { deliverVillageMail, type VillageMailDeps } from '../village-mail';
import { marketWorld, type MarketWorld } from './market-world';

// Výprava na trh nese zprávy (news.md – Pravidla 1–2; plán zpráv 2026-12-08 – Úloha 5): co ves
// znala v den odjezdu, se hostitel dozví v den příjezdu, výsledek trhu přinese domů zprávy hostitele
// a stopy přepadení na mapách cesty k nim přidá pošta.

const ORDER: MarketOrder = { give: { grain: 600 }, wants: { cows: 1 }, stayDays: 1 };
const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };
const mint: TidingFact = { kind: 'discovery', discovery: 'mint' };

type TidingsEvent = { villageId: string; day: number; ref: string; body: unknown };

/** Události `tidings` ve schránce vsi (všechny dny) i s `ref` zápisu. */
function tidingsOf(w: MarketWorld, villageId: string): TidingsEvent[] {
  // `ref` drží schránka stranou (jako sloupec v DB)
  const refOf = w.villages.inbox['refOf'];
  return w.villages.inbox.events
    .filter((e) => e.villageId === villageId && e.body.kind === 'tidings')
    .map(({ id, villageId: v, day, body }) => ({ villageId: v, day, ref: refOf.get(id)!, body }));
}

/** Den události druhu `kind` ve schránce vsi. */
async function dayOf(w: MarketWorld, villageId: string, kind: string): Promise<number> {
  const events = await w.villages.inbox.pending(villageId, -1, TOTAL_GAME_DAYS);
  const event = events.find((e) => e.body.kind === kind);
  expect(event).toBeDefined();
  return event!.day;
}

/** Zápisy kroniky o zprávách. */
function told(state: VillageState): Extract<ChronicleEvent, { kind: 'tiding' }>[] {
  return state.chronicle.filter(
    (e): e is Extract<ChronicleEvent, { kind: 'tiding' }> => e.kind === 'tiding',
  );
}

/** Svět: H zná vinici od D − 10, M ve světě zná zatím jen mincovnu (od D − 20). */
async function newsWorld(): Promise<MarketWorld> {
  const w = await marketWorld();
  w.villages.edit(w.h, (s) => {
    s.tidings = [{ fact: vine, since: D - 10 }];
  });
  w.villages.edit(w.m, (s) => {
    s.tidings = [{ fact: mint, since: D - 20 }];
  });
  return w;
}

/** Stopa přepadení na mapě `cell` ze dne `day`. */
const trace = (key: string, cell: { x: number; y: number }, day: number): CaravanRaidTrace => ({
  key,
  cell,
  day,
});

describe('výprava na trh nese zprávy', () => {
  it('hostitel zná od příjezdu, co ves znala v den odjezdu – ne co poznala den po něm', async () => {
    const w = await newsWorld();
    const trip = await w.depart(ORDER);
    // den po odjezdu se ves dozví ražbu mincí – výprava už je na cestě
    w.villages.edit(w.h, (s) => {
      s.tidings = [
        ...s.tidings!,
        { fact: { kind: 'raid', cell: { x: 5, y: 5 }, day: D }, since: D + 1 },
      ];
    });
    await deliverVillageMail(w.deps, w.h);
    const arrive = await dayOf(w, w.m, 'market-arrive');
    expect(tidingsOf(w, w.m)).toEqual([
      {
        villageId: w.m,
        day: arrive,
        ref: `${marketArrivalRef(trip.key)}:tidings`,
        body: { kind: 'tidings', tidings: [vine], source: 'trip' },
      },
    ]);
    await w.load(w.m, arrive);
    const m = w.state(w.m);
    expect(m.tidings).toContainEqual({ fact: vine, since: arrive });
    expect(m.tidings!.some((t) => t.fact.kind === 'raid')).toBe(false);
    expect(told(m).filter((e) => e.source === 'trip')).toEqual([
      { day: arrive, kind: 'tiding', fact: vine, source: 'trip' },
    ]);
  });

  it('výsledek trhu přinese domů zprávy hostitele', async () => {
    const w = await newsWorld();
    const trip = await w.depart(ORDER);
    await deliverVillageMail(w.deps, w.h);
    const arrive = await dayOf(w, w.m, 'market-arrive');
    await w.load(w.m, arrive + 2);
    await deliverVillageMail(w.deps, w.m);
    const back = await dayOf(w, w.h, 'market-result');
    const [event] = tidingsOf(w, w.h);
    expect(event).toMatchObject({
      day: back,
      ref: `${marketResultRef(trip.key)}:tidings`,
      body: { kind: 'tidings', source: 'trip' },
    });
    expect((event!.body as { tidings: TidingFact[] }).tidings).toContainEqual(mint);
    await w.load(w.h, back);
    const h = w.state(w.h);
    expect(h.tidings).toContainEqual({ fact: mint, since: back });
    expect(told(h)).toEqual([{ day: back, kind: 'tiding', fact: mint, source: 'trip' }]);
  });

  it('stopy přepadení na mapách cesty platné v den odjezdu přidá pošta', async () => {
    const w = await newsWorld();
    const traces = [
      // na mapě hostitele (cesta H 0,0 → M 1,0) – vidí ji
      trace('a', { x: 1, y: 0 }, D - 30),
      // mimo cestu
      trace('b', { x: 4, y: 4 }, D - 30),
      // přepadení až po odjezdu
      trace('c', { x: 1, y: 0 }, D + 3),
      // zastaralá stopa (přes rok)
      trace('d', { x: 1, y: 0 }, D - 400),
    ];
    const deps: VillageMailDeps = { ...w.deps, caravans: { raids: () => Promise.resolve(traces) } };
    await w.depart(ORDER);
    await deliverVillageMail(deps, w.h);
    const [event] = tidingsOf(w, w.m);
    expect((event!.body as { tidings: TidingFact[] }).tidings).toEqual([
      vine,
      { kind: 'raid', cell: { x: 1, y: 0 }, day: D - 30 },
    ]);
  });

  it('ves bez místa na mapě světa – zprávy jdou, stopy ne', async () => {
    const w = await newsWorld();
    const traces = [trace('a', { x: 1, y: 0 }, D - 30)];
    const deps: VillageMailDeps = {
      ...w.deps,
      caravans: { raids: () => Promise.resolve(traces) },
      settlements: {
        find: async (id) => {
          const s = await w.settlements.find(id);
          return s ? { ...s, worldCell: null } : null;
        },
        holderAt: (cell) => w.settlements.holderAt(cell),
        listActive: (ownerId) => w.settlements.listActive(ownerId),
      },
    };
    await w.depart(ORDER);
    await deliverVillageMail(deps, w.h);
    const [event] = tidingsOf(w, w.m);
    expect((event!.body as { tidings: TidingFact[] }).tidings).toEqual([vine]);
  });

  it('opakované doručení zprávy ani zápis kroniky nezdvojí', async () => {
    const w = await newsWorld();
    await w.depart(ORDER);
    const outbox = structuredClone(w.state(w.h).outbox);
    await deliverVillageMail(w.deps, w.h);
    // pád před smazáním odchozí schránky – pošta ji doručí znovu
    w.villages.edit(w.h, (s) => {
      s.outbox = structuredClone(outbox);
    });
    await deliverVillageMail(w.deps, w.h);
    expect(tidingsOf(w, w.m)).toHaveLength(1);
    const arrive = await dayOf(w, w.m, 'market-arrive');
    await w.load(w.m, arrive);
    expect(told(w.state(w.m))).toHaveLength(1);
  });

  it('ves mimo zprávy (bez `tidings`) – zpráva jako dřív, žádná událost zpráv', async () => {
    const w = await marketWorld();
    await w.depart(ORDER);
    const arrival = w.state(w.h).outbox!.find((m) => m.body.kind === 'market-arrive');
    expect(arrival).not.toHaveProperty('tidings');
    await deliverVillageMail(w.deps, w.h);
    expect(tidingsOf(w, w.m)).toEqual([]);
  });
});
