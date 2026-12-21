import { useState } from 'react';
import { BOOK_TABS, bookTabOnOpen, bookTabUsable, type BookTab, type BookTabs } from '@/lib/book';

/**
 * Panel záložky knihy – Upozornění, Kronika, Svět (`useNotices`, …), Rod, Vazalové, Doména,
 * Válka a Kontakt (`usePanels`); otevření zavře ostatní.
 */
export interface BookPage {
  open: boolean;
  toggle: () => void;
  close: () => void;
}

export interface BookControl {
  open: boolean;
  /** Otevřená záložka; null – kniha je zavřená. */
  tab: BookTab | null;
  tabs: BookTabs;
  /** Klik na knihu v liště: zavře ji, nebo otevře na záložce podle `bookTabOnOpen`. */
  toggle: () => void;
  /** Klik na záložku – zašedlou nebo chybějící neotevře. */
  select: (tab: BookTab) => void;
  /**
   * Zkratka záložky (J, U) a oštěpy války v liště: otevře knihu na ní, na otevřené záložce knihu
   * zavře.
   */
  toggleTab: (tab: BookTab) => void;
  close: () => void;
}

/**
 * Kniha (web-ui.md – Kniha): Upozornění, Kronika, Svět, Rod, Vazalové a Válka v jednom panelu.
 * Záložka = otevřený panel; panely se střídají samy (otevření jednoho zavře ostatní), kniha si
 * pamatuje naposledy otevřenou záložku.
 */
export function useBook({
  panels,
  tabs,
  unread,
  waiting,
}: {
  panels: Readonly<Record<BookTab, BookPage>>;
  tabs: BookTabs;
  /** Nepřečtená upozornění – klik na knihu pak otevře jejich záložku. */
  unread: number;
  /** Čekající věci rodu – bez nepřečtených upozornění otevře klik na knihu Vazalové. */
  waiting: number;
}): BookControl {
  const tab = BOOK_TABS.find((candidate) => panels[candidate].open) ?? null;
  const [last, setLast] = useState<BookTab | null>(null);
  if (tab !== null && tab !== last) setLast(tab);

  const select = (next: BookTab): void => {
    if (!panels[next].open && bookTabUsable(next, tabs)) panels[next].toggle();
  };
  // zavře všechny záložky bez ohledu na `open` z tohoto vykreslení – posluchač Esc okna (`Dialog`)
  // může držet zavření z dřívějšího vykreslení, kdy byla otevřená jiná záložka
  const close = (): void => {
    for (const page of BOOK_TABS) panels[page].close();
  };
  const toggle = (): void => {
    if (tab !== null) close();
    else select(bookTabOnOpen({ unread, waiting, last, tabs }));
  };
  const toggleTab = (next: BookTab): void => {
    if (tab === next) close();
    else select(next);
  };
  return { open: tab !== null, tab, tabs, toggle, select, toggleTab, close };
}
