'use client';

import { useEffect, useRef } from 'react';
import { useBook, type BookControl, type BookPage } from '@/hooks/use-book';
import { useChronicle, type ChronicleControl } from '@/hooks/use-chronicle';
import { useNotices, type NoticesControl } from '@/hooks/use-notices';
import { useWorldDescription, type WorldDescriptionControl } from '@/hooks/use-world-description';
import { usePanelHotkeys } from '@/hooks/use-panel-hotkeys';
import { villageActionNotices, type ActionNotice } from '@/lib/action-notices';
import type { BookTabs } from '@/lib/book';
import type { VillageView } from '@/lib/village-view';

/**
 * Kniha – záložky Upozornění, Kronika, Svět, Rod, Vazalové a Válka (web-ui.md – Kniha, Panel
 * Kronika, Panel Upozornění, Panel Svět, Zkratky panelů): kronika, upozornění a svět se střídají
 * navzájem i s nabídkou, rodem, vazaly a válkou (`othersOpen`, `closeOthers`); Rod, Vazalové
 * a Válka jsou panely z `usePanels` (`house`, `vassals`, `war`) – jejich otevření je
 * v `othersOpen`, takže ostatní záložky zavře. Zkratky J a U otevřou knihu na své záložce – kronika
 * jen u živé vsi.
 */
export function useHistoryPanels({
  view,
  noticeTick,
  othersOpen,
  closeOthers,
  hotkeys,
  tabs,
  house,
  vassals,
  domain,
  war,
  contact,
  waiting,
}: {
  view: VillageView | null;
  /** Čítač doručených upozornění mezi hráči (`usePlayerNotices`). */
  noticeTick: number;
  /** Je otevřená nabídka, záložka Rod, Vazalové nebo Válka? */
  othersOpen: boolean;
  /** Zavře nabídku a záložky Rod, Vazalové a Válka. */
  closeOthers: () => void;
  /** Zkratky panelů platí (nabídka zavřená a hra neskončila). */
  hotkeys: boolean;
  /** Které záložky kniha má (kronika u živé vsi, svět u vsi hráče a zda je zašedlý). */
  tabs: BookTabs;
  /** Záložka Rod – panel z `usePanels` (otevření načte rod znovu). */
  house: BookPage;
  /** Záložka Vazalové – panel z `usePanels` (otevření načte rod a odúmrti znovu). */
  vassals: BookPage;
  /** Záložka Doména – panel z `usePanels` (přebytek vlastních vsí rodu). */
  domain: BookPage;
  /** Záložka Válka – panel války z `usePanels` (otevření načte rod a průchody znovu). */
  war: BookPage;
  /** Záložka Kontakt – panel z `usePanels` (zpráva provozovateli hry). */
  contact: BookPage;
  /** Čekající věci rodu (pečeť) – bez nepřečtených upozornění otevře kniha Vazalové. */
  waiting: number;
}): {
  chronicle: ChronicleControl;
  noticeHistory: NoticesControl;
  world: WorldDescriptionControl;
  book: BookControl;
  /** Stavy vsi k reakci (záložka Upozornění, absence.md) – ukazují se, dokud trvají. */
  actionNotices: ActionNotice[];
  /** Číslo u knihy: nepřečtená uložená upozornění k reakci + stavy vsi k reakci. */
  noticesUnread: number;
} {
  const closeNoticesRef = useRef<() => void>(() => undefined);
  const closeWorldRef = useRef<() => void>(() => undefined);
  // Panel Kronika (absence.md – Návrat) – střídá se se záložkami Rod, Vazalové, Válka a nabídkou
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
  // Panel Upozornění (absence.md – Návrat) – střídá se s kronikou, rodem, válkou i nabídkou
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
  // Panel Svět (world-description.md) – střídá se s kronikou, upozorněními, rodem a válkou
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
  // stavy vsi k reakci se počítají do čísla u knihy, dokud trvají (absence.md); knihu na
  // Upozorněních otevřou jen nová uložená upozornění – trvalý stav (šetření jídlem…) by jinak
  // nedovolil otevřít naposledy otevřenou záložku (návrh Clauda)
  const actionNotices = villageActionNotices(view, view?.gameOver === true);
  const noticesUnread = noticeHistory.unread + actionNotices.length;
  const book = useBook({
    panels: { notices: noticeHistory, chronicle, world, house, vassals, domain, war, contact },
    tabs,
    unread: noticeHistory.unread,
    waiting,
  });
  // Zkratky J (Kronika) a U (Upozornění) otevřou knihu na své záložce – kronika jen u živé vsi
  usePanelHotkeys(book.toggleTab, hotkeys);
  return { chronicle, noticeHistory, world, book, actionNotices, noticesUnread };
}
