import { describe, expect, it } from 'vitest';
import { TOTAL_GAME_DAYS } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import type { VillageEvent, VillageMail, VillageState } from '../../domain/village';
import { D, homeVillage } from '../../domain/village/trade/__tests__/market-fixtures';
import { announcePlagueEnd, deliverVillageMail } from '../village-mail';
import { MarketWorld } from './market-world';

// Zpráva o moru (plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 10): ves A s morem pošle zprávu
// bez cíle, pošta ji rozešle do živých vsí do 3 map – i do vsí téhož hráče, do 4 map ne –, příjemce si ji zapíše do `plagueNews` a konec moru ji smaže. Opakované doručení nic nezdvojí.

/** Svět: A (Vlkov, 0,0), B (1,0), C (3,0), D (4,0), A2 téhož hráče (−2,2), vymřelá ves (2,0). */
interface NewsWorld {
  w: MarketWorld;
  a: string;
  b: string;
  c: string;
  d: string;
  a2: string;
  asleep: string;
}

const seat = (
  x: number,
  y = 0,
): { landscapeSeed: number; worldCell: { x: number; y: number } } => ({
  landscapeSeed: 31 + x * 7 + y,
  worldCell: { x, y },
});

async function newsWorld(): Promise<NewsWorld> {
  const w = new MarketWorld();
  const create = async (ownerId: string, x: number, y = 0, isSeat = true): Promise<string> => {
    const input = { ownerId, layerVersions: CURRENT_LAYER_VERSIONS, ...seat(x, y) };
    const s = isSeat ? await w.settlements.createSeat(input) : await w.settlements.create(input);
    return s!.id;
  };
  const add = async (settlementId: string, name: string, state?: VillageState): Promise<string> => {
    const { id } = await w.villages.add(settlementId, name, state ?? homeVillage());
    await w.load(id, D);
    return id;
  };
  const seatA = await create('hrac-a', 0);
  const a = await add(seatA, 'Vlkov');
  const b = await add(await create('hrac-b', 1), 'Lhota');
  const c = await add(await create('hrac-c', 3), 'Hradec');
  const d = await add(await create('hrac-d', 4), 'Dub');
  const a2 = await add(await create('hrac-a', -2, 2, false), 'Bor');
  const asleep = await add(await create('hrac-e', 2), 'Pustá', {
    ...homeVillage(),
    extinctDay: D - 400,
  });
  return { w, a, b, c, d, a2, asleep };
}

/** Zprávy o moru ve schránce vsi (všechny dny). */
async function newsEvents(w: MarketWorld, villageId: string): Promise<VillageEvent[]> {
  const events = await w.villages.inbox.pending(villageId, -1, TOTAL_GAME_DAYS);
  return events.filter((e) => e.body.kind === 'plague-news');
}

/** Ves A dostane vynucený mor v den `day` (domácnost prvního člověka). */
function forcePlague(world: NewsWorld, day: number): void {
  world.w.villages.edit(world.a, (s) => {
    s.disasters = { ...s.disasters, override: { plague: { [day]: s.people[0]!.dwellingId } } };
  });
}

/** Zprávy o moru v odchozí schránce vsi. */
const outboxNews = (s: VillageState): VillageMail[] =>
  (s.outbox ?? []).filter((m) => m.body.kind === 'plague-news');

describe('zpráva o moru – pošta', () => {
  it('dojde do vsí do 3 map (i téhož hráče), do 4 map ani do spící vsi ne', async () => {
    const world = await newsWorld();
    const { w } = world;
    forcePlague(world, D + 1);
    await w.load(world.a, D + 2);
    expect(outboxNews(w.state(world.a))).toHaveLength(1);
    expect(await deliverVillageMail(w.deps, world.a)).toBe(3);
    expect(outboxNews(w.state(world.a))).toEqual([]);
    const cellsOf = async (id: string): Promise<number[]> =>
      (await newsEvents(w, id)).map((e) =>
        e.body.kind === 'plague-news' ? e.body.news.cells : -1,
      );
    expect(await cellsOf(world.b)).toEqual([1]);
    expect(await cellsOf(world.a2)).toEqual([2]);
    expect(await cellsOf(world.c)).toEqual([3]);
    expect(await cellsOf(world.d)).toEqual([]);
    expect(await cellsOf(world.asleep)).toEqual([]);
    expect(await cellsOf(world.a)).toEqual([]);
    const [event] = await newsEvents(w, world.b);
    expect(event).toMatchObject({
      day: D + 1,
      body: {
        kind: 'plague-news',
        news: { villageId: world.a, name: 'Vlkov', cells: 1, since: D + 1 },
      },
    });
    expect(event!.body).not.toHaveProperty('ended');
  });

  it('opakované doručení nic nezdvojí; příjemce zprávu zapíše a konec moru ji smaže', async () => {
    const world = await newsWorld();
    const { w } = world;
    forcePlague(world, D + 1);
    await w.load(world.a, D + 2);
    const sent = outboxNews(w.state(world.a));
    expect(await deliverVillageMail(w.deps, world.a)).toBe(3);
    // táž zpráva znovu v odchozí schránce (souběh webu a workeru) – nic nového
    w.villages.edit(world.a, (s) => {
      s.outbox = [...(s.outbox ?? []), ...structuredClone(sent)];
    });
    expect(await deliverVillageMail(w.deps, world.a)).toBe(0);
    expect(await newsEvents(w, world.b)).toHaveLength(1);
    await w.load(world.b, D + 3);
    expect(w.state(world.b).plagueNews).toEqual([
      { villageId: world.a, name: 'Vlkov', cells: 1, since: D + 1 },
    ]);
    // mor ve vsi A skončí – zpráva o konci smaže zprávu u příjemců
    await w.load(world.a, D + 200);
    expect(w.state(world.a).plague).toBeUndefined();
    const ended = outboxNews(w.state(world.a));
    expect(ended).toEqual([expect.objectContaining({ ref: `plague-news:${D + 1}:end` })]);
    expect(await deliverVillageMail(w.deps, world.a)).toBe(3);
    await w.load(world.b, D + 201);
    expect(w.state(world.b).plagueNews).toBeUndefined();
    expect('plagueNews' in w.state(world.b)).toBe(false);
  });

  // plán nákaz – Dluhy (návrh Clauda): archivovaná ves se už nedoručí – konec moru jde před archivem
  it('před archivem: ves s morem pošle konec, opakování nic nezdvojí, ves bez moru nic', async () => {
    const world = await newsWorld();
    const { w } = world;
    forcePlague(world, D + 1);
    await w.load(world.a, D + 2);
    expect(await deliverVillageMail(w.deps, world.a)).toBe(3);
    await w.load(world.b, D + 3);
    expect(w.state(world.b).plagueNews).toHaveLength(1);
    const record = (await w.villages.find(world.a))!;
    expect(record.state.plague).toBeDefined();
    expect(await announcePlagueEnd(w.deps, record)).toBe(3);
    expect(await announcePlagueEnd(w.deps, record)).toBe(0);
    const [, end] = await newsEvents(w, world.b);
    // den konce = poslední den vsi A; B má spočtený D + 3 – schránka ho posune na první nespočtený
    expect(end).toMatchObject({
      day: Math.max(record.state.lastDay, D + 4),
      body: { kind: 'plague-news', news: { villageId: world.a, since: D + 1 }, ended: true },
    });
    await w.load(world.b, D + 10);
    expect(w.state(world.b).plagueNews).toBeUndefined();
    expect(await announcePlagueEnd(w.deps, (await w.villages.find(world.b))!)).toBe(0);
  });

  it('před archivem: nedoručený konec z odchozí schránky jde se svým dnem, začátek ne', async () => {
    const world = await newsWorld();
    const { w } = world;
    w.villages.edit(world.a, (s) => {
      s.outbox = [
        {
          villageId: '',
          day: D,
          ref: `plague-news:${D - 5}:start`,
          body: { kind: 'plague-news', news: { villageId: '', name: '', cells: 0, since: D - 5 } },
        },
        {
          villageId: '',
          day: D + 1,
          ref: `plague-news:${D - 5}:end`,
          body: {
            kind: 'plague-news',
            news: { villageId: '', name: '', cells: 0, since: D - 5 },
            ended: true,
          },
        },
      ];
    });
    expect(await announcePlagueEnd(w.deps, (await w.villages.find(world.a))!)).toBe(3);
    const events = await newsEvents(w, world.b);
    expect(events).toEqual([
      expect.objectContaining({ day: D + 1, body: expect.objectContaining({ ended: true }) }),
    ]);
  });

  it('odříznutá ves zprávu nikomu nedá – zpráva se jen smaže z odchozí schránky', async () => {
    const w = new MarketWorld();
    const lone = await w.settlements.create({
      ownerId: 'hrac-o',
      layerVersions: CURRENT_LAYER_VERSIONS,
      landscapeSeed: 5,
      localCell: { x: 0, y: 0 },
    });
    const { id } = await w.villages.add(lone!.id, 'Samota', homeVillage());
    const near = await w.settlements.createSeat({
      ownerId: 'hrac-n',
      layerVersions: CURRENT_LAYER_VERSIONS,
      ...seat(0),
    });
    const neighbour = (await w.villages.add(near!.id, 'Lhota', homeVillage())).id;
    w.villages.edit(id, (s) => {
      s.outbox = [
        {
          villageId: '',
          day: D,
          ref: `plague-news:${D}:start`,
          body: { kind: 'plague-news', news: { villageId: '', name: '', cells: 0, since: D } },
        },
      ];
    });
    expect(await deliverVillageMail(w.deps, id)).toBe(0);
    expect(w.state(id).outbox).toBeUndefined();
    expect(await newsEvents(w, neighbour)).toEqual([]);
  });
});
