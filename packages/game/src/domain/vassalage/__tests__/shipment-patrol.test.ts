import { describe, expect, it } from 'vitest';
import type { VillageState } from '../../village/types';
import {
  PATROL_BLOCKED_REASON,
  PATROL_TOLL_REASON,
  type RoutePatrol,
  type RoutePatrols,
} from '../../war/patrol-route';
import { VASSALAGE } from '../rules-vassalage';
import { dispatchShipment } from '../shipment';
import { bundle, DAY, sender } from './shipment-fixtures';

// Zásilka u hlídek na cestě (docs/design/patrols.md – Rozhodnutí plánu 7; plán 2026-12-05-patrols
// – Úloha 10): jako výprava na trh – rozhoduje při odeslání pro cestu tam i zpět nosičů.

const fee = (
  key: string,
  villageId: string,
  leg: 'there' | 'back',
  mapIndex: number,
  coins: number,
): RoutePatrol => ({ key, villageId, leg, mapIndex, verdict: { kind: 'fee', coins } });

/** Odesílatel s deseti mincemi. */
function rich(): VillageState {
  const s = sender();
  s.coins = 10;
  return s;
}

/** Zásilka obilí přes 3 mapy (domov 0, mezimapy 1 a 2, cíl 3) s hlídkami `met`. */
const input = (met?: RoutePatrol[]): Parameters<typeof dispatchShipment>[2] => ({
  bundle: bundle({ grainKg: 600 }),
  cells: 3,
  firstStep: 'E',
  fromVillageId: 'dub',
  ...(met ? { patrols: { lastMap: 3, met } } : {}),
});

const days = (s: VillageState): number => s.trade!.expeditions.at(-1)!.days;

describe('dispatchShipment u hlídek', () => {
  it('vlastní hlídka s ownPass false zásilku nepustí', () => {
    const blocked: RoutePatrol = {
      key: 'j:1',
      villageId: 'dub',
      leg: 'back',
      mapIndex: 0,
      verdict: { kind: 'blocked' },
    };
    expect(dispatchShipment(rich(), DAY, input([blocked]))).toEqual({
      ok: false,
      reason: PATROL_BLOCKED_REASON,
    });
  });

  it('cizí hlídka na cílové mapě – zaplatí při odjezdu', () => {
    const plain = dispatchShipment(rich(), DAY, input());
    const sent = dispatchShipment(rich(), DAY, input([fee('m:1', 'lhota', 'there', 3, 3)]));
    if (!plain.ok || !sent.ok) throw new Error('zásilka měla jít');
    expect(sent.arrivesDay).toBe(plain.arrivesDay);
    expect(sent.body).toEqual(plain.body);
    expect(days(sent.state)).toBe(days(plain.state));
    expect(sent.state.coins).toBe(7);
    expect(sent.state.outbox).toEqual([
      {
        villageId: 'lhota',
        day: DAY,
        ref: `toll:${sent.body.key}:m:1`,
        body: { kind: 'toll-paid', key: sent.body.key, coins: 3 },
      },
    ]);
  });

  it('drahá hlídka na mezimapě – objede (+ dny cesty za mapu)', () => {
    const plain = dispatchShipment(rich(), DAY, input());
    const sent = dispatchShipment(
      rich(),
      DAY,
      input([fee('x:1', 'x', 'there', 1, 1), fee('x:1', 'x', 'back', 1, 1)]),
    );
    if (!plain.ok || !sent.ok) throw new Error('zásilka měla jít');
    expect(sent.arrivesDay).toBe(plain.arrivesDay + VASSALAGE.travelDaysPerCell);
    expect(days(sent.state)).toBe(days(plain.state) + 2 * VASSALAGE.travelDaysPerCell);
    expect(sent.state.coins).toBe(10);
    expect(sent.state.outbox).toBeUndefined();
  });

  it('drahá hlídka na cílové mapě – nejede (PATROL_TOLL_REASON); mince v nákladu na mýto nejsou', () => {
    expect(dispatchShipment(rich(), DAY, input([fee('m:1', 'lhota', 'there', 3, 11)]))).toEqual({
      ok: false,
      reason: PATROL_TOLL_REASON,
    });
    const coins = {
      ...input([fee('m:1', 'lhota', 'there', 3, 3)]),
      bundle: bundle({ grainKg: 600, coins: 8 }),
    };
    expect(dispatchShipment(rich(), DAY, coins)).toEqual({ ok: false, reason: PATROL_TOLL_REASON });
  });

  it('bez hlídek beze změny', () => {
    const free: RoutePatrols['met'] = [
      { key: 'm:1', villageId: 'lhota', leg: 'there', mapIndex: 3, verdict: { kind: 'free' } },
    ];
    expect(dispatchShipment(rich(), DAY, input(free))).toEqual(
      dispatchShipment(rich(), DAY, input()),
    );
  });
});
