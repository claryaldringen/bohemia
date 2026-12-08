import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbChange } from '@bohemia/db';
import type { WarSceneView } from '@bohemia/game';
import type { ServerEventName } from '../protocol';
import type { ConnectionScope } from '../routing';

vi.mock('server-only', () => ({}));

const { createHub } = await import('../hub');
const { createWarComputers } = await import('../push-war');

// Počítadlo války (server-events.md – Válka): stav počítá táž funkce jako route, spojení dostane
// výsledek jen při změně klíče – takt války (null = `none`).

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const COALESCE_MS = 50;

const war = (tick: number): WarSceneView =>
  ({ campaignId: 'c1', tick, day: 1, side: 'defend' }) as unknown as WarSceneView;

function sink(scope: Partial<ConnectionScope>): {
  scope: ConnectionScope;
  send: (name: ServerEventName, data: unknown) => void;
  close: () => void;
  sent: { name: ServerEventName; data: unknown }[];
} {
  const sent: { name: ServerEventName; data: unknown }[] = [];
  return {
    scope: {
      playerId: 'p',
      villageId: null,
      settlementId: null,
      cell: null,
      ...scope,
    },
    send: (name, data) => sent.push({ name, data }),
    close: () => undefined,
    sent,
  };
}

/** Změna bodu tažení `c1` na políčku 1,1 (trigger `c`). */
const change = (t: number): DbChange => ({ k: 'c', id: 'c1', t, c: [[1, 1]], a: [], big: false });

describe('počítadlo války', () => {
  it('war nese klíč mapy a klíč taktu války', async () => {
    const computers = createWarComputers({ home: async () => war(41) });
    const home = await computers['war-home']!({
      what: 'war-home',
      playerId: 'p',
      settlementId: 's1',
    });
    expect(home).toEqual({
      name: 'war',
      data: { key: 'settlement:s1', war: war(41) },
      key: 'c1@41',
    });
  });

  it('stejný takt podruhé nic nepošle', async () => {
    const computers = createWarComputers({ home: async () => war(40) });
    const hub = createHub({ computers, coalesceMs: COALESCE_MS, log: () => undefined });
    const home = sink({ villageId: 'v1', settlementId: 's1', cell: { x: 1, y: 1 } });
    hub.add(home);
    hub.dispatch(change(40));
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
    hub.dispatch(change(40));
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
    expect(home.sent.filter((s) => s.name === 'war')).toHaveLength(1);
  });

  it('null po neprázdném pošle war: null', async () => {
    let current: WarSceneView | null = war(40);
    const computers = createWarComputers({ home: async () => current });
    const hub = createHub({ computers, coalesceMs: COALESCE_MS, log: () => undefined });
    const home = sink({ villageId: 'v1', settlementId: 's1', cell: { x: 1, y: 1 } });
    hub.add(home);
    hub.dispatch(change(40));
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
    current = null;
    hub.dispatch(change(80));
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
    expect(home.sent.filter((s) => s.name === 'war').map((s) => s.data)).toEqual([
      { key: 'settlement:s1', war: war(40) },
      { key: 'settlement:s1', war: null },
    ]);
  });
});
