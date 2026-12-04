// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayIndexOf } from '@bohemia/game';
import { chroniclePage } from '@/lib/chronicle-view';
import type { WorldTextSection } from '@/lib/world-description-text';
import { useChronicle, type ChronicleControl } from '../use-chronicle';
import { useWorldDescription, type WorldDescriptionControl } from '../use-world-description';

// Panel Svět: popis se načte při každém otevření; střídá se s Kronikou (otevření jednoho zavře druhý).

vi.mock('@/app/game/actions', () => ({ getChronicle: vi.fn(), getWorldDescription: vi.fn() }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const flush = (): Promise<void> => act(async () => {});

const SECTIONS: WorldTextSection[] = [{ heading: 'Na sever:', text: 'Nikdo z nás tam nebyl.' }];

/** Svět a Kronika vedle sebe, svázané stejně jako v `useHistoryPanels`. */
function setup(result: () => WorldTextSection[] | { error: string }): {
  draw: (villageId: string | null) => void;
  world: () => WorldDescriptionControl;
  chronicle: () => ChronicleControl;
  load: ReturnType<typeof vi.fn>;
} {
  let world: WorldDescriptionControl | null = null;
  let chronicle: ChronicleControl | null = null;
  const load = vi.fn(() => Promise.resolve(result()));
  const loadChronicle = vi.fn((input: { villageId: string; before: number | null }) =>
    Promise.resolve(
      chroniclePage(
        [{ day: dayIndexOf({ year: 500, month: 1, day: 1 }), kind: 'village-founded' }],
        'Lhota',
        {
          before: input.before,
        },
      ),
    ),
  );
  let closeChronicle: () => void = () => undefined;
  let closeWorld: () => void = () => undefined;
  function Probe({ villageId }: { villageId: string | null }): null {
    chronicle = useChronicle({
      villageId,
      latest: undefined,
      othersOpen: false,
      closeOthers: () => closeWorld(),
      load: loadChronicle,
    });
    world = useWorldDescription({
      villageId,
      othersOpen: false,
      closeOthers: () => closeChronicle(),
      load,
    });
    closeChronicle = chronicle.close;
    closeWorld = world.close;
    return null;
  }
  return {
    draw: (villageId) => act(() => root.render(<Probe villageId={villageId} />)),
    world: () => world!,
    chronicle: () => chronicle!,
    load,
  };
}

describe('stav panelu Svět', () => {
  it('otevření načte popis vsi; každé otevření znovu', async () => {
    const { draw, world, load } = setup(() => SECTIONS);
    draw('v1');
    expect(load).not.toHaveBeenCalled();
    act(() => world().toggle());
    await flush();
    expect(load).toHaveBeenCalledWith({ villageId: 'v1' });
    expect(world().open).toBe(true);
    expect(world().sections).toEqual(SECTIONS);
    act(() => world().toggle());
    expect(world().open).toBe(false);
    act(() => world().toggle());
    expect(world().sections).toBeNull();
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(world().sections).toEqual(SECTIONS);
  });

  it('otevření světa zavře kroniku a naopak', async () => {
    const { draw, world, chronicle } = setup(() => SECTIONS);
    draw('v1');
    act(() => chronicle().toggle());
    await flush();
    expect(chronicle().open).toBe(true);
    act(() => world().toggle());
    await flush();
    expect(world().open).toBe(true);
    expect(chronicle().open).toBe(false);
    act(() => chronicle().toggle());
    await flush();
    expect(chronicle().open).toBe(true);
    expect(world().open).toBe(false);
  });

  it('chyba serveru se ukáže a po zavření i znovuotevření se zkusí znovu', async () => {
    let answer: WorldTextSection[] | { error: string } = {
      error: 'Kolem je jen odříznutá krajina.',
    };
    const { draw, world, load } = setup(() => answer);
    draw('v1');
    act(() => world().toggle());
    await flush();
    expect(world().error).toBe('Kolem je jen odříznutá krajina.');
    expect(world().sections).toBeNull();
    answer = SECTIONS;
    act(() => world().close());
    act(() => world().toggle());
    await flush();
    expect(world().error).toBeNull();
    expect(world().sections).toEqual(SECTIONS);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('jiná ves panel zavře', async () => {
    const { draw, world } = setup(() => SECTIONS);
    draw('v1');
    act(() => world().toggle());
    await flush();
    draw('v2');
    expect(world().open).toBe(false);
  });
});
