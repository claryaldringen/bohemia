'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GridCell, TravellerOnCell } from '@bohemia/game';
import { travellersKey, type TravellersResponse } from '@/lib/travellers-view';
import { useServerResync } from './use-server-events';

// Kdo právě jde mapou vsi (docs/code/scene-village.md – Karavany kupců ve scéně): `GET
// /api/travellers?village=` při zapnutí (scéna už je), změně vsi a pak každých
// `TRAVELLERS_POLL_MS`, jen ve viditelném panelu (server-events.md – Co ještě běží po časovači);
// skrytý panel se neptá a po návratu (a po každém `sync` s mezerou) se doptá přes obnovy událostí
// ze serveru. Žádný dotaz každý snímek; pohyb mezi dotazy dopočte scéna z času vstupu a odchodu.
// Nový seznam jen při změně (`travellersKey`).

/** Jak často se web ptá, kdo jde mapou (ms) – mapu přejdou asi za herní den (≈ 86 s). */
export const TRAVELLERS_POLL_MS = 30_000;

const NONE: TravellerOnCell[] = [];

/**
 * Kdo jde mapou vsi `villageId`; vypnuté dotazování nebo bez vsi = prázdno. Změna `refresh` (začátek
 * či konec přepadení karavany na mapě – `caravanRaidsKey`) seznam načte hned znovu.
 */
export function useTravellers(
  villageId: string | null,
  enabled: boolean,
  refresh = '',
): TravellerOnCell[] {
  return useTravellersAt(
    villageId === null ? null : `village=${encodeURIComponent(villageId)}`,
    enabled,
    refresh,
  );
}

/**
 * Karavany kupců na cizí mapě `cell`, kde stojí hlouček hráče (`GET /api/travellers?map=` – plán
 * 2026-12-06-groups, Úloha B14); vypnuté dotazování nebo bez mapy = prázdno.
 */
export function useMapCaravans(
  cell: GridCell | null,
  enabled: boolean,
  refresh = '',
): TravellerOnCell[] {
  return useTravellersAt(cell === null ? null : `map=${cell.x},${cell.y}`, enabled, refresh);
}

/** Kdo jde mapou podle dotazu `query` (`village=…` nebo `map=x,y`); bez dotazu = prázdno. */
function useTravellersAt(
  query: string | null,
  enabled: boolean,
  refresh: string,
): TravellerOnCell[] {
  const [state, setState] = useState<{
    query: string | null;
    key: string;
    list: TravellerOnCell[];
  }>({ query: null, key: '', list: NONE });
  // dotaz aktuálního zapnutí – obnova po `sync` (návrat do panelu, výpadek spojení) ho zavolá hned
  const loadRef = useRef<(() => void) | null>(null);
  const resync = useCallback(() => loadRef.current?.(), []);
  useServerResync(resync);
  useEffect(() => {
    if (!enabled || query === null) return;
    let alive = true;
    const load = async (): Promise<void> => {
      // výpadek sítě nebo vadná odpověď nesmí nic rozbít – seznam doplní další dotaz
      let body: TravellersResponse;
      try {
        const response = await fetch(`/api/travellers?${query}`, { cache: 'no-store' });
        body = (await response.json()) as TravellersResponse;
      } catch (error) {
        console.warn('Kdo jde mapou, se nepodařilo načíst.', error);
        return;
      }
      if (!alive || 'error' in body || !Array.isArray(body.travellers)) return;
      const list = body.travellers;
      const key = travellersKey(list);
      setState((prev) =>
        prev.query === query && prev.key === key
          ? prev
          : { query, key, list: list.length > 0 ? list : NONE },
      );
    };
    void load();
    loadRef.current = (): void => void load();
    // dotazování po intervalu jen ve viditelném panelu – skrytý se neptá, po návratu se doptá
    // obnova po `sync` (spojení událostí se ve skrytém panelu zavírá, návrat je mezera)
    let timer: ReturnType<typeof setInterval> | null = null;
    const schedule = (): void => {
      if (timer !== null) clearInterval(timer);
      timer =
        document.visibilityState === 'visible'
          ? setInterval(() => void load(), TRAVELLERS_POLL_MS)
          : null;
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      alive = false;
      loadRef.current = null;
      document.removeEventListener('visibilitychange', schedule);
      if (timer !== null) clearInterval(timer);
    };
  }, [query, enabled, refresh]);
  // seznam jiné vsi či mapy (hráč přepnul) se neukáže
  return state.query === query && enabled ? state.list : NONE;
}
