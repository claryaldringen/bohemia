'use client';

import { useEffect, useRef } from 'react';
import { useBook, type BookControl } from '@/hooks/use-book';
import { useChronicle, type ChronicleControl } from '@/hooks/use-chronicle';
import { useNotices, type NoticesControl } from '@/hooks/use-notices';
import { useWorldDescription, type WorldDescriptionControl } from '@/hooks/use-world-description';
import { usePanelHotkeys } from '@/hooks/use-panel-hotkeys';
import type { BookTabs } from '@/lib/book';
import type { VillageView } from '@/lib/village-view';

/**
 * Kniha – záložky Kronika, Upozornění a Svět (web-ui.md – Kniha, Panel Kronika, Panel Upozornění,
 * Panel Svět, Zkratky panelů): střídají se navzájem i s nabídkou a panely rodu a války
 * (`othersOpen`, `closeOthers`); zkratky J a U otevřou knihu na své záložce – kronika jen u živé vsi.
 */
export function useHistoryPanels({
  view,
  noticeTick,
  othersOpen,
  closeOthers,
  hotkeys,
  tabs,
}: {
  view: VillageView | null;
  /** Čítač doručených upozornění mezi hráči (`usePlayerNotices`). */
  noticeTick: number;
  /** Je otevřená nabídka, panel rodu nebo války? */
  othersOpen: boolean;
  /** Zavře nabídku a panely rodu a války. */
  closeOthers: () => void;
  /** Zkratky panelů platí (nabídka zavřená a hra neskončila). */
  hotkeys: boolean;
  /** Které záložky kniha má (kronika u živé vsi, svět u vsi hráče a zda je zašedlý). */
  tabs: BookTabs;
}): {
  chronicle: ChronicleControl;
  noticeHistory: NoticesControl;
  world: WorldDescriptionControl;
  book: BookControl;
} {
  const closeNoticesRef = useRef<() => void>(() => undefined);
  const closeWorldRef = useRef<() => void>(() => undefined);
  // Panel Kronika (absence.md – Návrat) – střídá se s panely rodu, války a nabídkou
  const chronicle = useChronicle({
    villageId: view && !view.extinct ? view.id : null,
    latest: view?.chronicle[0],
    othersOpen,
    closeOthers: () => {
      closeOthers();
      closeNoticesRef.current();
      closeWorldRef.current();
    },
  });
  // Panel Upozornění (absence.md – Návrat) – střídá se s kronikou, panely rodu a války i nabídkou
  const noticeHistory = useNotices({
    tick: noticeTick,
    enabled: true,
    othersOpen,
    closeOthers: () => {
      closeOthers();
      chronicle.close();
      closeWorldRef.current();
    },
  });
  // Panel Svět (world-description.md) – střídá se s kronikou, upozorněními, panely rodu a války
  const world = useWorldDescription({
    villageId: view && !view.extinct ? view.id : null,
    othersOpen,
    closeOthers: () => {
      closeOthers();
      chronicle.close();
      noticeHistory.close();
    },
  });
  useEffect(() => {
    closeNoticesRef.current = noticeHistory.close;
    closeWorldRef.current = world.close;
  }, [noticeHistory.close, world.close]);
  // Kniha v liště – záložka = otevřený panel; po kliku nepřečtená upozornění, jinak naposledy otevřená
  const book = useBook({
    panels: { chronicle, world, notices: noticeHistory },
    tabs,
    unread: noticeHistory.unread,
  });
  // Zkratky J (Kronika) a U (Upozornění) otevřou knihu na své záložce – kronika jen u živé vsi
  usePanelHotkeys(book.toggleTab, hotkeys);
  return { chronicle, noticeHistory, world, book };
}
