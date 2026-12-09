import { describe, expect, it } from 'vitest';
import { TOTAL_GAME_DAYS } from '../../domain/calendar';
import {
  departMarket,
  type Direction8,
  type VillageEvent,
  type VillageState,
} from '../../domain/village';
import { plagueKnownIn } from '../../domain/village/disasters/plague-news';
import { newSteward } from '../../domain/village/steward/steward-state';
import { plagueThreat } from '../../domain/village/steward/steward-plague';
import { D, homeVillage } from '../../domain/village/trade/__tests__/market-fixtures';
import type { Tiding, TidingFact } from '../../domain/world/tidings';
import { deliverVillageMail } from '../village-mail';
import { marketWorld, thirdVillage, type MarketWorld } from './market-world';

// Zpráva o moru jde s lidmi (news.md – Mor, body 1–4; plán zpráv 2026-12-08 – Úloha 6): ves s morem
// ji dává každému, kdo od ní odchází – výprava na trh ji donese hostiteli (s odesílatelem
// a vzdáleností), soused bez styků se nedozví nic; pošta do 3 map skončila. Konec moru dojde
// s dalším nositelem a zprávu nahradí; správce zavírá podle zprávy do 3 map.

const ORDER = { give: { grain: 600 }, wants: { cows: 1 }, stayDays: 1 };

/** Mor ve vsi Vlkov (H na políčku 0,0) k dni `seen`. */
const vlkov = (w: MarketWorld, seen: number, sick: boolean, cells?: number): TidingFact => ({
  kind: 'plague',
  villageId: w.h,
  name: 'Vlkov',
  cell: { x: 0, y: 0 },
  seen,
  sick,
  ...(cells !== undefined ? { cells } : {}),
});

/** Zprávy o moru ve všech událostech schránky vsi (i z doby pošty do 3 map). */
async function plagueEvents(w: MarketWorld, villageId: string): Promise<VillageEvent[]> {
  const events = await w.villages.inbox.pending(villageId, -1, TOTAL_GAME_DAYS);
  return events.filter(
    (e) =>
      e.body.kind === 'plague-news' ||
      (e.body.kind === 'tidings' && e.body.tidings.some((f) => f.kind === 'plague')),
  );
}

/** Den události druhu `kind` ve schránce vsi. */
async function dayOf(w: MarketWorld, villageId: string, kind: string): Promise<number> {
  const events = await w.villages.inbox.pending(villageId, -1, TOTAL_GAME_DAYS);
  return events.find((e) => e.body.kind === kind)!.day;
}

/** Zprávy o moru v cizích vsích, které ves zná (bez moru vsi o sobě). */
const plagueTidings = (s: VillageState): Tiding[] =>
  (s.tidings ?? []).filter((t) => t.fact.kind === 'plague' && t.fact.villageId !== '');

/** Výprava ze vsi `fromId` na trh do M v den `day` (ves dopočítaná do toho dne). */
async function departOn(
  w: MarketWorld,
  fromId: string,
  day: number,
  firstStep: Direction8,
): Promise<void> {
  await w.load(fromId, day);
  const home = (await w.villages.find(fromId))!;
  const sent = departMarket(home.state, day, ORDER, {
    villageId: w.m,
    name: 'Lhota',
    cells: 1,
    firstStep,
    homeVillageId: fromId,
    homeName: home.name,
  });
  if (!sent.ok) throw new Error(sent.reason);
  expect(await w.villages.save(fromId, sent.state, home.version)).not.toBeNull();
}

/** Svět: H (Vlkov) s morem od D − 3 a M (Lhota) se správcem – obě ve zprávách. */
async function sickWorld(): Promise<MarketWorld> {
  const w = await marketWorld();
  w.villages.edit(w.h, (s) => {
    s.tidings = [];
    const sick = { [s.people[0]!.dwellingId]: D + 10 };
    s.plague = { since: D - 3, source: 'forced', sick, done: [], dead: 0 };
  });
  w.villages.edit(w.m, (s) => {
    s.tidings = [];
    s.steward = newSteward(D - 1, true);
  });
  return w;
}

describe('zpráva o moru jde s výpravou', () => {
  it('výprava ze vsi s morem donese hostiteli „mor“ i nákazu; soused bez styků nic', async () => {
    const w = await sickWorld();
    const x = await thirdVillage(w, { ...homeVillage(), tidings: [] });
    await w.depart(ORDER);
    const outbox = w.state(w.h).outbox!;
    expect(outbox.some((m) => m.body.kind === 'plague-news')).toBe(false);
    const departDay = outbox.find((m) => m.body.kind === 'market-arrive')!.departDay!;
    await deliverVillageMail(w.deps, w.h);
    const arrive = await dayOf(w, w.m, 'market-arrive');
    const [event] = await plagueEvents(w, w.m);
    expect(event).toMatchObject({ day: arrive, body: { kind: 'tidings', source: 'trip' } });
    // mor odesílatele k dni odchodu, vzdálenost 1 mapa od Lhoty
    expect(event!.body.kind === 'tidings' && event!.body.tidings).toContainEqual(
      vlkov(w, departDay, true, 1),
    );
    const arrival = (await w.villages.inbox.pending(w.m, -1, TOTAL_GAME_DAYS)).find(
      (e) => e.body.kind === 'market-arrive',
    )!;
    expect(arrival.body.kind === 'market-arrive' && arrival.body.arrival.plague).toBe(true);
    await w.load(w.m, arrive);
    const m = w.state(w.m);
    expect(plagueTidings(m)).toEqual([{ fact: vlkov(w, departDay, true, 1), since: arrive }]);
    expect(plagueKnownIn(m, w.h)).toBe(true);
    // správce zavírá – zpráva o moru do 3 map od výpravy
    expect(plagueThreat(m)).toBe(true);
    expect(m.stewardGuards?.wanted).toBe(true);
    // Hradec (2 mapy od Vlkova) s nikým nemluvil – neví nic, ani do 3 map
    expect(await plagueEvents(w, x)).toEqual([]);
    expect(plagueTidings(w.state(x))).toEqual([]);
  });

  it('konec moru dojde s dalším nositelem a zprávu nahradí; o sobě ves zprávu nedostane', async () => {
    const w = await sickWorld();
    // Hradec se dozví, že ve Vlkově mor přešel (D + 5), a pak jede na trh do Lhoty
    const x = await thirdVillage(w, {
      ...homeVillage(),
      tidings: [{ fact: vlkov(w, D + 5, false), since: D + 5 }],
    });
    await w.depart(ORDER);
    await deliverVillageMail(w.deps, w.h);
    const first = await dayOf(w, w.m, 'tidings');
    await w.load(w.m, first);
    expect(plagueKnownIn(w.state(w.m), w.h)).toBe(true);
    await departOn(w, x, D + 6, 'W');
    await deliverVillageMail(w.deps, x);
    const days = (await w.villages.inbox.pending(w.m, -1, TOTAL_GAME_DAYS))
      .filter((e) => e.body.kind === 'tidings')
      .map((e) => e.day);
    await w.load(w.m, Math.max(...days));
    const m = w.state(w.m);
    expect(plagueTidings(m).map((t) => t.fact)).toEqual([vlkov(w, D + 5, false, 1)]);
    expect(plagueKnownIn(m, w.h)).toBe(false);
    // výsledek trhu nese domů zprávy Lhoty – o moru ve Vlkově Vlkov sám nic neslyší
    await w.load(w.m, Math.max(...days) + 3);
    await deliverVillageMail(w.deps, w.m);
    const home = (await w.villages.inbox.pending(w.h, -1, TOTAL_GAME_DAYS)).filter(
      (e) => e.body.kind === 'tidings',
    );
    expect(home.length).toBeGreaterThan(0);
    for (const e of home) {
      const facts = e.body.kind === 'tidings' ? e.body.tidings : [];
      expect(facts.some((f) => f.kind === 'plague' && f.villageId === w.h)).toBe(false);
    }
  });
});
