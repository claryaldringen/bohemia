import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RELOAD_QUIET_MS,
  RELOADED_FOR_KEY,
  holdReload,
  reloadHolds,
  reloadWhenQuiet,
  type BuildReloadDeps,
} from '../build-reload';

// Šetrné nové načtení po nasazení (server-events.md – Nasazení – Nová verze a otevřené panely):
// až v klidné chvíli, ne uprostřed akce ani psaní, a kvůli jednomu buildu serveru jen jednou.

interface Harness {
  deps: BuildReloadDeps;
  reload: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  store: Map<string, string>;
  input: () => void;
  setTyping: (value: boolean) => void;
}

function harness(): Harness {
  const store = new Map<string, string>();
  const inputs = new Set<() => void>();
  let typing = false;
  const reload = vi.fn();
  const warn = vi.fn();
  return {
    deps: {
      storage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => void store.set(key, value),
      },
      typing: () => typing,
      onInput: (fn) => {
        inputs.add(fn);
        return () => inputs.delete(fn);
      },
      reload,
      warn,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    },
    reload,
    warn,
    store,
    input: () => {
      for (const fn of [...inputs]) fn();
    },
    setTyping: (value) => {
      typing = value;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  expect(reloadHolds()).toBe(0);
});

describe('reloadWhenQuiet', () => {
  it('v klidu načte stránku znovu po RELOAD_QUIET_MS a zapamatuje si build serveru', () => {
    const h = harness();
    reloadWhenQuiet(h.deps, 'b2');
    vi.advanceTimersByTime(RELOAD_QUIET_MS - 1);
    expect(h.reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(h.reload).toHaveBeenCalledTimes(1);
    expect(h.store.get(RELOADED_FOR_KEY)).toBe('b2');
  });

  it('kliknutí nebo klávesa klidnou chvíli posune', () => {
    const h = harness();
    reloadWhenQuiet(h.deps, 'b2');
    vi.advanceTimersByTime(RELOAD_QUIET_MS - 100);
    h.input();
    vi.advanceTimersByTime(RELOAD_QUIET_MS - 100);
    expect(h.reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(h.reload).toHaveBeenCalledTimes(1);
  });

  it('uprostřed rozdělané akce nenačte – až po jejím konci', () => {
    const h = harness();
    const release = holdReload();
    reloadWhenQuiet(h.deps, 'b2');
    vi.advanceTimersByTime(RELOAD_QUIET_MS * 5);
    expect(h.reload).not.toHaveBeenCalled();
    release();
    release(); // druhé uvolnění nic nepokazí
    vi.advanceTimersByTime(RELOAD_QUIET_MS);
    expect(h.reload).toHaveBeenCalledTimes(1);
  });

  it('dokud hráč píše do pole, nenačte', () => {
    const h = harness();
    h.setTyping(true);
    reloadWhenQuiet(h.deps, 'b2');
    vi.advanceTimersByTime(RELOAD_QUIET_MS * 5);
    expect(h.reload).not.toHaveBeenCalled();
    h.setTyping(false);
    vi.advanceTimersByTime(RELOAD_QUIET_MS);
    expect(h.reload).toHaveBeenCalledTimes(1);
  });

  it('kvůli témuž buildu serveru se panel znovu nenačte (žádná smyčka), kvůli dalšímu ano', () => {
    const h = harness();
    h.store.set(RELOADED_FOR_KEY, 'b2');
    reloadWhenQuiet(h.deps, 'b2');
    vi.advanceTimersByTime(RELOAD_QUIET_MS * 5);
    expect(h.reload).not.toHaveBeenCalled();
    expect(h.warn).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    reloadWhenQuiet(h.deps, 'b3');
    vi.advanceTimersByTime(RELOAD_QUIET_MS);
    expect(h.reload).toHaveBeenCalledTimes(1);
  });

  it('bez sessionStorage načte znovu (jen bez pojistky)', () => {
    const h = harness();
    reloadWhenQuiet({ ...h.deps, storage: null }, 'b2');
    vi.advanceTimersByTime(RELOAD_QUIET_MS);
    expect(h.reload).toHaveBeenCalledTimes(1);
  });
});
