// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TravellerOnCell } from '@bohemia/game';
import { TRAVELLERS_POLL_MS, useTravellers } from '../use-travellers';

// Kdo právě jde mapou vsi (docs/code/scene-village.md – Karavany kupců ve scéně): dotaz při
// zapnutí a pak každých `TRAVELLERS_POLL_MS`; stejný klíč vrátí týž seznam, výpadek sítě nechá poslední
// seznam, vypnutý hook se neptá.

let host: HTMLDivElement;
let root: Root;
let seen: TravellerOnCell[] = [];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  seen = [];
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
  act(() => root.render(<Probe villageId={villageId} enabled={enabled} />));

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

  it('vypnutý hook ani bez vsi se neptá', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ travellers: [trip] }));
    vi.stubGlobal('fetch', fetchMock);
    render('v1', false);
    await tick(TRAVELLERS_POLL_MS);
    render(null);
    await tick(TRAVELLERS_POLL_MS);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
  });
});
