'use client';

import { useEffect, useRef } from 'react';
import { useBook, type BookControl, type BookPage } from '@/hooks/use-book';
import { useChronicle, type ChronicleControl } from '@/hooks/use-chronicle';
import { useNotices, type NoticesControl } from '@/hooks/use-notices';
import { useWorldDescription, type WorldDescriptionControl } from '@/hooks/use-world-description';
import { usePanelHotkeys } from '@/hooks/use-panel-hotkeys';
import type { BookTabs } from '@/lib/book';
import type { VillageView } from '@/lib/village-view';

/**
 * Kniha – záložky Upozornění, Kronika, Svět a Rod a vazalové (web-ui.md – Kniha, Panel Kronika,
 * Panel Upozornění, Panel Svět, Zkratky panelů): kronika, upozornění a svět se střídají navzájem
 * i s nabídkou, rodem a panelem války (`othersOpen`, `closeOthers`); rod je panel z `usePanels`
 * (`house`) – jeho otevření je v `othersOpen`, takže ostatní záložky zavře. Zkratky J a U otevřou
 * knihu na své záložce – kronika jen u živé vsi.
 */
export function useHistoryPanels({
  view,
  noticeTick,
  othersOpen,
  closeOthers,
  hotkeys,
  tabs,
  house,
  waiting,
}: {
  view: VillageView | null;
  /** Čítač doručených upozornění mezi hráči (`usePlayerNotices`). */
  noticeTick: number;
  /** Je otevřená nabídka, záložka rodu nebo panel války? */
  othersOpen: boolean;
  /** Zavře nabídku, záložku rodu a panel války. */
  closeOthers: () => void;
  /** Zkratky panelů platí (nabídka zavřená a hra neskončila). */
  hotkeys: boolean;
  /** Které záložky kniha má (kronika u živé vsi, svět u vsi hráče a zda je zašedlý). */
  tabs: BookTabs;
  /** Záložka Rod a vazalové – panel rodu z `usePanels` (otevření načte rod znovu). */
  house: BookPage;
  /** Čekající věci rodu (pečeť) – bez nepřečtených upozornění otevře kniha rod. */
  waiting: number;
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
  // Kniha v liště – záložka = otevřený panel; po kliku nepřečtená upozornění, jinak čekající věci
  // rodu, jinak naposledy otevřená
  const book = useBook({
    panels: { notices: noticeHistory, chronicle, world, house },
    tabs,
    unread: noticeHistory.unread,
    waiting,
  });
  // Zkratky J (Kronika) a U (Upozornění) otevřou knihu na své záložce – kronika jen u živé vsi
  usePanelHotkeys(book.toggleTab, hotkeys);
  return { chronicle, noticeHistory, world, book };
}
