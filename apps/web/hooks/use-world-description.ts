'use client';

import { useCallback, useEffect, useState } from 'react';
import { getWorldDescription } from '@/app/game/actions';
import type { WorldTextSection } from '@/lib/world-description-text';

const CONNECTION_FAILED = 'Spojení se serverem selhalo.';

type Load = (input: { villageId: string }) => Promise<WorldTextSection[] | { error: string }>;

/** Stav panelu Svět pro `VillageGame` a lištu. */
export interface WorldDescriptionControl {
  open: boolean;
  /** Úseky popisu; null – načítá se. */
  sections: WorldTextSection[] | null;
  error: string | null;
  toggle: () => void;
  close: () => void;
}

/**
 * Panel Svět (world-description.md): popis se načte při každém otevření (znalost rodu se mezitím
 * mění – zprávy kupců, výpravy), ne z paměti. Panely vpravo nahoře se střídají: otevření světa
 * zavře ostatní (`closeOthers`), otevření jiného panelu (`othersOpen`) zavře svět. Jiná ves =
 * zavřený panel.
 */
export function useWorldDescription({
  villageId,
  othersOpen,
  closeOthers,
  load = getWorldDescription,
}: {
  villageId: string | null;
  othersOpen: boolean;
  closeOthers: () => void;
  load?: Load;
}): WorldDescriptionControl {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<{
    villageId: string;
    sections: WorldTextSection[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [othersBefore, setOthersBefore] = useState(othersOpen);
  if (othersBefore !== othersOpen) {
    setOthersBefore(othersOpen);
    if (othersOpen) setOpen(false);
  }
  const [villageBefore, setVillageBefore] = useState(villageId);
  if (villageBefore !== villageId) {
    setVillageBefore(villageId);
    setOpen(false);
  }

  useEffect(() => {
    if (!open || villageId === null) return;
    let live = true;
    void load({ villageId })
      .then((result) => {
        if (!live) return;
        if ('error' in result) {
          setError(result.error);
          return;
        }
        setError(null);
        setShown({ villageId, sections: result });
      })
      .catch(() => {
        if (live) setError(CONNECTION_FAILED);
      });
    return () => {
      live = false;
    };
  }, [open, villageId, load]);

  const sections = shown && shown.villageId === villageId ? shown.sections : null;
  const close = useCallback((): void => setOpen(false), []);
  const toggle = (): void => {
    if (open) {
      setOpen(false);
      return;
    }
    closeOthers();
    setError(null);
    // popis se při každém otevření načte znovu – starý se nepokazí ukázat
    setShown(null);
    setOpen(true);
  };

  return { open, sections, error, toggle, close };
}
