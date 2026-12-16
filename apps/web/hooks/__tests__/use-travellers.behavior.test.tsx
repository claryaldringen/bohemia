// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TravellerOnCell } from '@bohemia/game';
import { TRAVELLERS_POLL_MS, useTravellers } from '../use-travellers';
import { fakeServerEvents, type FakeServerEvents } from './server-events-test-utils';

// Kdo právě jde mapou vsi (docs/code/scene-village.md – Karavany kupců ve scéně): dotaz při
// zapnutí a pak každých `TRAVELLERS_POLL_MS` jen ve viditelném panelu, po `sync` s mezerou znovu;
// stejný klíč vrátí týž seznam, výpadek sítě nechá poslední seznam, vypnutý hook se neptá.

let host: HTMLDivElement;
let root: Root;
let seen: TravellerOnCell[] = [];
let events: FakeServerEvents;
let visibility: DocumentVisibilityState = 'visible';

function setVisibility(value: DocumentVisibilityState): void {
  visibility = value;
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  seen = [];
  events = fakeServerEvents();
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Probe({ villageId, enabled }: { villageId: string | null; enabled: boolean }): null {
  seen = useTravellers(villageId, enabled);
  return null;
}
const render = (villageId: string | null, enabled = true): void =>
  act(() => root.render(events.wrap(<Probe villageId={villageId} enabled={enabled} />)));

const trip: TravellerOnCell = {
  key: 'trip:7:there',
  kind: 'market',
  prev: null,
  next: { x: 1, y: 0 },
  enterMs: 1000,
  exitMs: 9000,
  waiting: false,
  party: { people: 2, carts: 0, cattle: 0, horses: 0 },
};
const ok = (body: unknown): Response => ({ json: () => Promise.resolve(body) }) as Response;
const tick = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe('useTravellers', () => {
  it('dotaz při zapnutí a po intervalu; stejný klíč – týž seznam', async () => {
    // každá odpověď nový seznam se stejným obsahem
    const fetchMock = vi.fn(() => Promise.resolve(ok({ travellers: [{ ...trip }] })));
    vi.stubGlobal('fetch', fetchMock);
    render('v1');
    await tick(10);
    expect(fetchMock).toHaveBeenCalledWith('/api/travellers?village=v1', { cache: 'no-store' });
    expect(seen).toEqual([trip]);
    const first = seen;
    await tick(TRAVELLERS_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // stejný klíč – týž seznam (scéna se nepřestaví)
    expect(seen).toBe(first);
  });

  it('výpadek sítě nechá poslední seznam', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok({ travellers: [trip] }))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render('v1');
    await tick(10);
    await tick(TRAVELLERS_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([trip]);
  });

  it('skrytý panel se neptá; po `sync` s mezerou (návrat do panelu) se doptá a ptá se zase po intervalu', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(ok({ travellers: [trip] })));
    vi.stubGlobal('fetch', fetchMock);
    render('v1');
    await tick(10);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    setVisibility('hidden');
    await tick(TRAVELLERS_POLL_MS * 3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // návrat: spojení událostí se naváže a jeho `sync` (mezera – skrytý panel) zavolá obnovy
    setVisibility('visible');
    act(() => events.resync());
    await tick(10);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await tick(TRAVELLERS_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('`sync` s mezerou (výpadek spojení) seznam načte hned', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(ok({ travellers: [trip] })));
    vi.stubGlobal('fetch', fetchMock);
    render('v1');
    await tick(10);
    act(() => events.resync());
    await tick(10);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('vypnutý hook ani bez vsi se neptá', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ travellers: [trip] }));
    vi.stubGlobal('fetch', fetchMock);
    render('v1', false);
    await tick(TRAVELLERS_POLL_MS);
    render(null);
    await tick(TRAVELLERS_POLL_MS);
    act(() => events.resync());
    await tick(10);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
  });
});
