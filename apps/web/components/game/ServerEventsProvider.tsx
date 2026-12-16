'use client';

import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { ServerEventsContext } from '@/hooks/use-server-events';
import { reloadWhenQuiet, type BuildReloadDeps } from '@/lib/build-reload';
import { setE2EHook } from '@/lib/e2e-hooks';
import {
  ServerEventsClient,
  type EventSourceLike,
  type ServerEventsDeps,
} from '@/lib/server-events/client';
import { SERVER_BUILD_ID } from '@/lib/server-events/protocol';

// Jedno spojení událostí ze serveru na panel prohlížeče (docs/code/server-events.md – Klient):
// klient vznikne jednou při vykreslení (nic neotevírá) a běží od efektu – hooky dětí si mezitím
// nastaví rozsah a posluchače, takže první spojení má hned celý rozsah.

/** Vstup hráče, který posouvá klidnou chvíli pro nové načtení (pohyb myši ne – ten je pořád). */
const INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel'] as const;

/** `sessionStorage` může být zakázaná (soukromý režim, nastavení) – pak bez pojistky proti smyčce. */
function sessionStore(): BuildReloadDeps['storage'] {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Pole, do kterých hráč psal (událost `input`) – jen jejich text by nové načtení zahodilo. */
const edited = new WeakSet<EventTarget>();

function onEdit(e: Event): void {
  if (e.target !== null) edited.add(e.target);
}

/** Textová pole bez rozepsaného textu (zaškrtávátka, posuvníky, tlačítka) nevadí. */
const NOT_TEXT = ['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file'];

/**
 * Hráč má rozepsaný text: pole s kurzorem, do kterého psal a není prázdné. Prázdné pole s kurzorem
 * (otevřený dialog) ani předvyplněné, na které nesáhl, nové načtení nezdrží.
 */
function typing(): boolean {
  const el = document.activeElement;
  if (el === null || !edited.has(el)) return false;
  if (el instanceof HTMLTextAreaElement) return el.value !== '';
  if (el instanceof HTMLInputElement) return !NOT_TEXT.includes(el.type) && el.value !== '';
  return el instanceof HTMLElement && el.isContentEditable && (el.textContent ?? '') !== '';
}

const BROWSER_RELOAD: BuildReloadDeps = {
  storage: sessionStore(),
  typing,
  onInput: (fn) => {
    for (const name of INPUT_EVENTS)
      window.addEventListener(name, fn, { capture: true, passive: true });
    return () => {
      for (const name of INPUT_EVENTS) window.removeEventListener(name, fn, { capture: true });
    };
  },
  reload: () => window.location.reload(),
  warn: (message) => console.warn(message),
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (timer) => window.clearTimeout(timer as number),
};

const BROWSER: ServerEventsDeps = {
  // obsluhy `onopen` / `onerror` klient jen nastavuje a událost, se kterou je EventSource volá,
  // nečte – typy prohlížeče je chtějí s argumentem
  open: (url) => new EventSource(url) as unknown as EventSourceLike,
  visible: () => document.visibilityState === 'visible',
  onVisibilityChange: (fn) => {
    document.addEventListener('visibilitychange', fn);
    return () => document.removeEventListener('visibilitychange', fn);
  },
  build: SERVER_BUILD_ID,
  outdated: (serverBuild) => reloadWhenQuiet(BROWSER_RELOAD, serverBuild),
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (timer) => window.clearTimeout(timer as number),
};

export function ServerEventsProvider({ children }: { children: ReactNode }): ReactElement {
  const [client] = useState(() => new ServerEventsClient(BROWSER));
  useEffect(() => {
    // rozepsaný text sledujeme od začátku – nasazení může přijít, když už hráč píše
    window.addEventListener('input', onEdit, { capture: true, passive: true });
    client.start();
    // testovací háčky: stav spojení a výpadek sítě (e2e/server-events.spec.ts)
    setE2EHook('serverEvents', () => ({ status: client.status(), received: client.received() }));
    setE2EHook('dropServerEvents', () => client.drop());
    return () => {
      setE2EHook('serverEvents', undefined);
      setE2EHook('dropServerEvents', undefined);
      window.removeEventListener('input', onEdit, { capture: true });
      client.stop();
    };
  }, [client]);
  return <ServerEventsContext.Provider value={client}>{children}</ServerEventsContext.Provider>;
}
