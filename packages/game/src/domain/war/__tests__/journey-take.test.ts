import { describe, expect, it } from 'vitest';
import type { VillageState } from '../../village/types';
import type { JourneyCommand, JourneyIntent, JourneyState } from '../journey-types';
import { stepJourney } from '../journey';
import type { CampaignWorld } from '../war-types';
import {
  after,
  DAY_TICKS,
  enemyVillage,
  NEAR,
  party,
  presenceIn,
  worldOf,
  type CaptureRun,
} from './capture-fixtures';

// Odvoz skupinou (plán Dobývání budov – Úloha 7; building-capture.md – Vybavení budovy, Odvézt):
// stojící hlouček na mapě vsi ve válce naloží vybavení budov k dispozici bez placení; ves se o tom
// dozví `building-taken`. Zahrnuje i souběh odvozu a dopočtu vsi (nic se nevezme dvakrát).

type Take = Extract<JourneyCommand, { kind: 'take-goods' }>;

const take = (wants: Take['wants'], raw?: Take['raw']): Take => ({
  kind: 'take-goods',
  villageId: 'knezice',
  wants,
  ...(raw ? { raw } : {}),
});

/** Příkaz v příštím taktu a `ticks` taktů celkem. */
function command(
  world: CampaignWorld,
  from: JourneyState,
  body: JourneyCommand | null,
  ticks = 1,
): CaptureRun {
  const intents: JourneyIntent[] =
    body === null ? [] : [{ tick: from.tick + 1, seq: 1, byPlayer: 'p1', body }];
  const step = stepJourney(from, from.tick + ticks, intents, world);
  expect(step.waiting).toBeNull();
  return {
    state: step.state,
    events: step.villageEvents,
    notices: step.notices,
    fightCommands: step.journeyCommands ?? [],
  };
}

const run = (world: CampaignWorld, from: JourneyState, body: Take, ticks = 1): CaptureRun =>
  command(world, from, body, ticks);

/** Hlouček míří jinam (v pohybu). */
function walkingParty(men: number): JourneyState {
  const s = party(men, NEAR);
  for (const g of s.groups) {
    g.arrived = false;
    g.goal = { cell: { ...g.cell }, pos: { x: NEAR.x + 200, z: NEAR.z } } as never;
  }
  return s;
}

const takenBodies = (r: CaptureRun): unknown[] =>
  r.events.map((e) => e.body).filter((b) => b.kind === 'building-taken');

const coinsIn = (events: readonly { body: unknown }[]): number =>
  events.reduce((sum, e) => {
    const b = e.body as { kind: string; eaten?: true; goods: { coins?: number } };
    return sum + (b.kind === 'building-taken' && !b.eaten ? (b.goods.coins ?? 0) : 0);
  }, 0);

describe('Odvoz skupinou – příkaz take-goods', () => {
  it('stojící hlouček odveze vybrané – náklad ve skupině, building-taken po budovách', () => {
    const r = run(
      worldOf(enemyVillage()),
      party(2, NEAR, { carts: 1 }),
      take({ coins: 12, ironBars: 40 }),
    );
    expect(r.state.herd?.goods).toEqual({ coins: 12, ironBars: 40 });
    expect(takenBodies(r)).toEqual([
      {
        kind: 'building-taken',
        journeyId: r.state.id,
        building: { kind: 'dwelling', dwellingId: 1 },
        goods: { coins: 12 },
      },
      {
        kind: 'building-taken',
        journeyId: r.state.id,
        building: { kind: 'dwelling', dwellingId: 5 },
        goods: { ironBars: 40 },
      },
    ]);
    expect(r.notices[0]).toMatchObject({
      kind: 'group-took',
      payload: { goods: { coins: 12, ironBars: 40 } },
    });
  });

  it('chce víc, než je k dispozici – jen co je; nevejde se – zbytek zůstane', () => {
    expect(
      run(worldOf(enemyVillage()), party(2, NEAR, { carts: 1 }), take({ coins: 99 })).state.herd
        ?.goods,
    ).toEqual({ coins: 12 });
    expect(
      run(worldOf(enemyVillage()), party(1, NEAR, { foodKg: 0 }), take({ ironBars: 40 })).state.herd
        ?.goods,
    ).toEqual({ ironBars: 25 });
  });

  it('suroviny dílny se odvezou taky', () => {
    const r = run(worldOf(enemyVillage()), party(2, NEAR, { carts: 1 }), take({}, { oreKg: 30 }));
    expect(r.state.herd?.raw).toEqual({ oreKg: 30 });
    expect(r.notices[0]).toMatchObject({ kind: 'group-took', payload: { raw: { oreKg: 30 } } });
  });

  it('podvržené zboží, které v budovách není – group-take-refused nothing', () => {
    expect(
      run(worldOf(enemyVillage()), party(2, NEAR), take({ furs: 5 })).notices[0],
    ).toMatchObject({ kind: 'group-take-refused', payload: { reason: 'nothing' } });
  });

  it('budova s cizími lidmi se nepočítá', () => {
    const w = worldOf(enemyVillage(), {
      facts: [presenceIn({ kind: 'dwelling', dwellingId: 1 }, 'h-knezice')],
    });
    expect(run(w, party(2, NEAR), take({ coins: 12 })).notices[0]).toMatchObject({
      payload: { reason: 'nothing' },
    });
  });

  it('ves v míru – peace; hlouček v pohybu – busy; NPC velitel – npc-led', () => {
    expect(
      run(worldOf(enemyVillage(), { peace: true }), party(2, NEAR), take({ coins: 1 })).notices[0],
    ).toMatchObject({ payload: { reason: 'peace' } });
    expect(
      run(worldOf(enemyVillage()), walkingParty(2), take({ coins: 1 })).notices[0],
    ).toMatchObject({ payload: { reason: 'busy' } });
    expect(
      run(worldOf(enemyVillage()), party(2, NEAR, { npc: true }), take({ coins: 1 })).notices[0],
    ).toMatchObject({ payload: { reason: 'npc-led' } });
  });

  it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () => {
    const from = party(2, NEAR, { carts: 1 });
    const intent: JourneyIntent = {
      tick: from.tick + 1,
      seq: 1,
      byPlayer: 'p1',
      body: take({ coins: 12 }),
    };
    const go = (chunk: number): string => {
      let state = structuredClone(from);
      const events: unknown[] = [];
      const notices: unknown[] = [];
      while (state.tick < from.tick + 80) {
        const step = stepJourney(
          state,
          Math.min(from.tick + 80, state.tick + chunk),
          state.tick === from.tick ? [intent] : [],
          worldOf(enemyVillage()),
        );
        events.push(...step.villageEvents);
        notices.push(...step.notices);
        state = step.state;
      }
      return JSON.stringify([state, events, notices]);
    };
    const whole = go(80);
    expect([1, 7, 40].every((c) => go(c) === whole)).toBe(true);
  });
});

describe('Odvoz skupinou – souběh s dopočtem vsi (Úloha 2, recenze)', () => {
  /** Svět, jehož ves `holder.v` se mění mezi kroky (dopočet vsi). */
  const live = (holder: { v: VillageState }): CampaignWorld => {
    const base = worldOf(holder.v);
    return {
      ...base,
      villageAt: (id, day) => (id === 'knezice' ? holder.v : base.villageAt(id, day)),
    };
  };

  it('ves spočtená do dne odvozu: druhý odvoz týž den i po zápisu vsi nevezme totéž', () => {
    const holder = { v: enemyVillage() };
    const first = command(live(holder), party(2, NEAR, { carts: 1 }), take({ coins: 12 }));
    expect(coinsIn(first.events)).toBe(12);
    // týž den podruhé – ves o prvním ještě neví
    const second = command(live(holder), first.state, take({ coins: 12 }));
    expect(coinsIn(second.events)).toBe(0);
    // ves dopočte další den a zapíše schránku (zpráva `building-taken` na lastDay + 1)
    holder.v = after(holder.v, [...first.events, ...second.events], holder.v.lastDay + 1);
    const third = command(live(holder), second.state, take({ coins: 12 }), DAY_TICKS + 2);
    expect(coinsIn(third.events)).toBe(0);
    expect(holder.v.coins ?? 0).toBe(0);
  });

  it('ves je dál než výprava (lastDay > den výpravy): schránka posune zprávu za lastDay, nevezme se dvakrát', () => {
    const holder = { v: enemyVillage() };
    holder.v.lastDay += 3;
    const first = command(live(holder), party(2, NEAR, { carts: 1 }), take({ coins: 12 }));
    expect(coinsIn(first.events)).toBe(12);
    // schránka vsi: zpráva pro už spočtený den připadne na lastDay + 1
    const posted = first.events.map((e) => ({ ...e, day: Math.max(e.day, holder.v.lastDay + 1) }));
    const second = command(live(holder), first.state, take({ coins: 12 }));
    expect(coinsIn(second.events)).toBe(0);
    holder.v = after(holder.v, posted, holder.v.lastDay + 1);
    const third = command(live(holder), second.state, take({ coins: 12 }), DAY_TICKS + 2);
    expect(coinsIn(third.events)).toBe(0);
    expect(holder.v.coins ?? 0).toBe(0);
  });
});
