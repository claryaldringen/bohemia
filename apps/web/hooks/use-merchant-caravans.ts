'use client';

import { useEffect, useState } from 'react';
import type { CaravanOnCell } from '@bohemia/game';
import { merchantCaravansKey, type MerchantCaravansResponse } from '@/lib/merchant-caravans-view';

// Karavany kupců na mapě vsi (docs/code/scene-village.md – Karavany kupců ve scéně): `GET
// /api/caravans?village=` při zapnutí (scéna už je), změně vsi a pak každých
// `MERCHANT_CARAVANS_POLL_MS` – žádný dotaz každý snímek; pohyb mezi dotazy dopočte scéna z času
// vjezdu a výjezdu. Nový seznam jen při změně (`merchantCaravansKey`).

/** Jak často se web ptá na karavany na mapě (ms) – mapu přejdou asi za herní den (≈ 86 s). */
export const MERCHANT_CARAVANS_POLL_MS = 30_000;

const NONE: CaravanOnCell[] = [];

/** Karavany kupců na mapě vsi `villageId`; vypnuté dotazování nebo bez vsi = prázdno. */
export function useMerchantCaravans(villageId: string | null, enabled: boolean): CaravanOnCell[] {
  const [state, setState] = useState<{
    village: string | null;
    key: string;
    list: CaravanOnCell[];
  }>({ village: null, key: '', list: NONE });
  useEffect(() => {
    if (!enabled || villageId === null) return;
    let alive = true;
    const load = async (): Promise<void> => {
      // výpadek sítě nebo vadná odpověď nesmí nic rozbít – seznam doplní další dotaz
      let body: MerchantCaravansResponse;
      try {
        const response = await fetch(`/api/caravans?village=${encodeURIComponent(villageId)}`, {
          cache: 'no-store',
        });
        body = (await response.json()) as MerchantCaravansResponse;
      } catch (error) {
        console.warn('Karavany na mapě se nepodařilo načíst.', error);
        return;
      }
      if (!alive || 'error' in body || !Array.isArray(body.caravans)) return;
      const list = body.caravans;
      const key = merchantCaravansKey(list);
      setState((prev) =>
        prev.village === villageId && prev.key === key
          ? prev
          : { village: villageId, key, list: list.length > 0 ? list : NONE },
      );
    };
    void load();
    const timer = setInterval(() => void load(), MERCHANT_CARAVANS_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [villageId, enabled]);
  // seznam jiné vsi (hráč přepnul) se neukáže
  return state.village === villageId && enabled ? state.list : NONE;
}
