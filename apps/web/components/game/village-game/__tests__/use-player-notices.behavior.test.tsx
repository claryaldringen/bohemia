// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PlayerNotice } from '@bohemia/game';
import type { NoticeLine } from '../../hud/NoticeLines';
import { usePlayerNotices, type PlayerNotices } from '../use-player-notices';

// Řádek upozornění je vidět i nad otevřenou knihou (web-ui.md – Řádky upozornění): klik na
// varování otevře dvorec vsi, který leží pod knihou – kniha se proto napřed zavře; záložky Vazalové
// a Válka a odvody kniha nezakryje, ty ji nezavírají.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const calls: string[] = [];
let lines: readonly NoticeLine[] = [];
let notices: PlayerNotices | null = null;
let root: Root;

const openVillage = { current: (villageId: string): void => void calls.push(`ves ${villageId}`) };
const closeBook = { current: (): void => void calls.push('zavřít knihu') };

function Host(): ReactElement | null {
  notices = usePlayerNotices({
    refreshHouse: () => Promise.resolve(),
    openVassals: () => calls.push('vazalové'),
    openWar: () => calls.push('válka'),
    openLevy: () => Promise.resolve(),
    openVillage,
    closeBook,
    mergeNotices: (received) => (lines = received),
  });
  return null;
}

const notice = (over: Partial<PlayerNotice>): PlayerNotice => ({
  id: 5,
  playerId: 'p1',
  kind: 'invite-accepted',
  payload: { name: 'Ctibor' },
  gameDay: 10,
  createdAt: new Date('2026-11-05T10:00:00Z'),
  readAt: null,
  ...over,
});

beforeEach(() => {
  calls.length = 0;
  lines = [];
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Host />));
});

afterEach(() => {
  act(() => root.unmount());
});

describe('usePlayerNotices – klik na řádek', () => {
  it('varování napřed zavře knihu, pak otevře dvorec vsi', () => {
    act(() =>
      notices!.show([
        notice({ kind: 'army-warned', payload: { villageId: 'v1', name: 'Kněžice' } }),
      ]),
    );
    expect(lines).toHaveLength(1);
    lines[0]!.onOpen!();
    expect(calls).toEqual(['zavřít knihu', 'ves v1']);
  });

  it('pozvánka otevře Vazalové bez zavření knihy (záložka knihy)', () => {
    act(() => notices!.show([notice({})]));
    lines[0]!.onOpen!();
    expect(calls).toEqual(['vazalové']);
  });

  it('každá dávka zvedne čítač pro panel Upozornění', () => {
    const before = notices!.tick;
    act(() => notices!.show([notice({})]));
    expect(notices!.tick).toBe(before + 1);
    act(() => notices!.show([]));
    expect(notices!.tick).toBe(before + 1);
  });
});
