'use client';

import { useEffect, useState } from 'react';
import type { TravellerOnCell } from '@bohemia/game';
import { travellersKey, type TravellersResponse } from '@/lib/travellers-view';

// Kdo právě jde mapou vsi (docs/code/scene-village.md – Karavany kupců ve scéně): `GET
// /api/travellers?village=` při zapnutí (scéna už je), změně vsi a pak každých
// `TRAVELLERS_POLL_MS` – žádný dotaz každý snímek; pohyb mezi dotazy dopočte scéna z času vstupu
// a odchodu. Nový seznam jen při změně (`travellersKey`).

/** Jak často se web ptá, kdo jde mapou (ms) – mapu přejdou asi za herní den (≈ 86 s). */
export const TRAVELLERS_POLL_MS = 30_000;

const NONE: TravellerOnCell[] = [];

/** Kdo jde mapou vsi `villageId`; vypnuté dotazování nebo bez vsi = prázdno. */
export function useTravellers(villageId: string | null, enabled: boolean): TravellerOnCell[] {
  const [state, setState] = useState<{
    village: string | null;
    key: string;
    list: TravellerOnCell[];
  }>({ village: null, key: '', list: NONE });
  useEffect(() => {
    if (!enabled || villageId === null) return;
    let alive = true;
    const load = async (): Promise<void> => {
      // výpadek sítě nebo vadná odpověď nesmí nic rozbít – seznam doplní další dotaz
      let body: TravellersResponse;
      try {
        const response = await fetch(`/api/travellers?village=${encodeURIComponent(villageId)}`, {
          cache: 'no-store',
        });
        body = (await response.json()) as TravellersResponse;
      } catch (error) {
        console.warn('Kdo jde mapou, se nepodařilo načíst.', error);
        return;
      }
      if (!alive || 'error' in body || !Array.isArray(body.travellers)) return;
      const list = body.travellers;
      const key = travellersKey(list);
      setState((prev) =>
        prev.village === villageId && prev.key === key
          ? prev
          : { village: villageId, key, list: list.length > 0 ? list : NONE },
      );
    };
    void load();
    const timer = setInterval(() => void load(), TRAVELLERS_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [villageId, enabled]);
  // seznam jiné vsi (hráč přepnul) se neukáže
  return state.village === villageId && enabled ? state.list : NONE;
}
