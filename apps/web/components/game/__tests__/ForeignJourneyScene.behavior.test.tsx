// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpeditionOrders } from '../village-game/use-expedition-orders';
import { ForeignJourneyScene } from '../ForeignJourneyScene';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Scéna cizí mapy (journey.md – Scéna cizí mapy) nese i panel vybrané cizí budovy k dispozici výpravě
// (building-capture.md – Zapálit): scéna vsi se při sledování vojvody odpojí i s panelem výběru, takže
// klik na dům cizí vsi by jinak panel s Zapálit nikdy neukázal.

vi.mock('../GameView', () => ({ GameView: () => null }));
vi.mock('@/hooks/use-foreign-trails', () => ({ useForeignTrails: () => undefined }));
vi.mock('@/hooks/use-journey-visitors', () => ({ useCellVisitors: () => [] }));
vi.mock('@/hooks/use-travellers', () => ({ useMapCaravans: () => [] }));
vi.mock('../hud/ExpeditionButtons', () => ({ ExpeditionButtons: () => null }));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  // krajina mapy se nenačte – HUD scény stojí i bez ní
  vi.stubGlobal('fetch', () => new Promise(() => undefined));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const ordersWith = (over: Partial<ExpeditionOrders>): ExpeditionOrders =>
  ({
    away: null,
    back: () => undefined,
    bindForeign: () => undefined,
    buttons: null,
    command: vi.fn(),
    patrol: null,
    attack: null,
    note: null,
    foreignBuilding: null,
    ...over,
  }) as unknown as ExpeditionOrders;

const render = (orders: ExpeditionOrders): void =>
  act(() =>
    root.render(
      <ForeignJourneyScene
        cell={{ x: 3, y: 4 }}
        journey={null}
        clock={{ startMs: 0, endMs: 1, offsetMs: 0 } as never}
        orders={orders}
      />,
    ),
  );

describe('ForeignJourneyScene – cizí budova', () => {
  it('vybraná cizí budova k dispozici ukáže panel; Zapálit pošle set-fire', () => {
    const command = vi.fn();
    const building = { kind: 'dwelling', dwellingId: 7 } as const;
    render(ordersWith({ command, foreignBuilding: { villageId: 'b', building, inside: 0 } }));
    const panel = container.querySelector('[data-testid="selection-panel"]');
    expect(panel?.getAttribute('data-kind')).toBe('foreign-building');
    act(() =>
      (container.querySelector('[data-testid="foreign-burn"]') as HTMLButtonElement).click(),
    );
    expect(command).toHaveBeenCalledWith(
      { kind: 'set-fire', villageId: 'b', building },
      expect.anything(),
    );
  });

  it('bez vybrané cizí budovy panel výběru není', () => {
    render(ordersWith({}));
    expect(container.querySelector('[data-testid="selection-panel"]')).toBeNull();
  });
});
