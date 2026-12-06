'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  visitorsKey,
  type ExpeditionVisitor,
  type JourneyVisitorsResponse,
} from '@/lib/journey-view';
import { useSerialRefresh, useServerEvent, useServerResync } from './use-server-events';

// Jezdci na mapě vsi (lord-control.md – Soused; journey.md – Scéna vsi): vlastní výjezd vždy, cizí
// jen v dohledu domů. Seznam nese událost serveru `visitors` (server-events.md – Výpravy); jeden
// `GET /api/journey?visitors=` jde při zapnutí (`enabled` – scéna už je), změně vsi a na obnovu po
// mezeře (`sync`). Hráč s otevřenou vsí dostane stav i při připojení (`scopeTasks`). Nový seznam
// jen při změně taktu nebo výjezdů.

const NONE: ExpeditionVisitor[] = [];

/** Jezdci na mapě vsi `villageId`; vypnuté dotazování nebo bez vsi = prázdno. */
export function useJourneyVisitors(
  villageId: string | null,
  enabled: boolean,
): ExpeditionVisitor[] {
  const [visitors, setVisitors] = useState<ExpeditionVisitor[]>(NONE);
  // klíč posledního seznamu; null – server ještě neodpověděl
  const keyRef = useRef<string | null>(null);
  const villageRef = useRef(villageId);
  // počet událostí – odpověď dotazu, během kterého přišla událost, je starší a zahodí se
  const eventsRef = useRef(0);
  const onRef = useRef(enabled && villageId !== null);
  onRef.current = enabled && villageId !== null;

  // jiná ves – seznam se zahodí; přepnutí `enabled` ho nemění (událost platí vždy)
  useEffect(() => {
    villageRef.current = villageId;
    keyRef.current = null;
    setVisitors(NONE);
  }, [villageId]);

  const apply = useCallback((list: readonly ExpeditionVisitor[]): void => {
    const key = visitorsKey(list);
    if (key === keyRef.current) return;
    keyRef.current = key;
    setVisitors(list.length > 0 ? [...list] : NONE);
  }, []);

  const load = useCallback(async (): Promise<void> => {
    if (villageId === null) return;
    const seen = eventsRef.current;
    // výpadek sítě nebo vadná odpověď nesmí nic rozbít – stav doplní další událost nebo obnova
    let body: JourneyVisitorsResponse;
    try {
      const response = await fetch(`/api/journey?visitors=${encodeURIComponent(villageId)}`, {
        cache: 'no-store',
      });
      body = (await response.json()) as JourneyVisitorsResponse;
    } catch (error) {
      console.warn('Jezdce na mapě se nepodařilo načíst.', error);
      return;
    }
    if ('error' in body || !Array.isArray(body.visitors)) return;
    // odpověď k jiné vsi (hráč mezitím přepnul) nebo starší než poslední událost se zahodí
    if (villageRef.current === villageId && eventsRef.current === seen) apply(body.visitors);
  }, [villageId, apply]);

  const ask = useSerialRefresh(load, 'Jezdce na mapě se nepodařilo načíst.');
  const refresh = useCallback((): void => {
    if (onRef.current) ask();
  }, [ask]);
  const on = enabled && villageId !== null;
  useEffect(() => {
    if (on) ask();
  }, [on, villageId, ask]);
  // událost platí vždy, když sedí ves; `enabled` řídí jen dotaz
  useServerEvent('visitors', (event) => {
    if (event.villageId !== villageRef.current) return;
    eventsRef.current++;
    apply(event.visitors);
  });
  useServerResync(refresh);
  return villageId !== null ? visitors : NONE;
}

/**
 * Skupiny výprav na cizí mapě `cell` za skupinou hráče (plán 2026-12-06-groups – Úloha A4;
 * `GET /api/journey?visitors=<x>,<y>`): vlastní vždy, cizí v dohledu hloučků hráče. Dotaz jde při
 * zapnutí a s každou změnou `key` (takty vlastních výprav – kontrolní body se ukládají společně);
 * výpadek sítě nechá poslední seznam.
 */
export function useCellVisitors(
  cell: { x: number; y: number } | null,
  key: string,
): ExpeditionVisitor[] {
  const [visitors, setVisitors] = useState<ExpeditionVisitor[]>(NONE);
  const at = cell ? `${cell.x},${cell.y}` : null;
  const lastRef = useRef<string | null>(null);
  useEffect(() => {
    lastRef.current = null;
    setVisitors(NONE);
  }, [at]);
  useEffect(() => {
    if (at === null) return;
    let live = true;
    void fetch(`/api/journey?visitors=${at}`, { cache: 'no-store' })
      .then((response) => response.json() as Promise<JourneyVisitorsResponse>)
      .then((body) => {
        if (!live || 'error' in body || !Array.isArray(body.visitors)) return;
        const next = visitorsKey(body.visitors);
        if (next === lastRef.current) return;
        lastRef.current = next;
        setVisitors(body.visitors.length > 0 ? body.visitors : NONE);
      })
      .catch((error: unknown) => console.warn('Skupiny na mapě se nepodařilo načíst.', error));
    return () => {
      live = false;
    };
  }, [at, key]);
  return at === null ? NONE : visitors;
}
