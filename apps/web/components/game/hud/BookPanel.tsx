'use client';

import type { ReactElement, ReactNode } from 'react';
import { BOOK_TAB_NAMES, BOOK_TABS, type BookTab, type BookTabs } from '@/lib/book';
import { PANEL_HOTKEYS } from '@/lib/panel-keys';
import { Dialog } from './Dialog';
import { Tooltip } from './Tooltip';

const TAB_ICONS: Readonly<Record<BookTab, string>> = {
  chronicle: '/icons/resources/chronicle.png',
  world: '/icons/resources/world.png',
  notices: '/icons/resources/bell.png',
};

/** Popisek záložky – u Kroniky a Upozornění se zkratkou (J, U). */
function tabTooltip(tab: BookTab): ReactNode {
  const hotkey = tab === 'world' ? null : PANEL_HOTKEYS[tab].label;
  return (
    <span className="whitespace-nowrap">
      {BOOK_TAB_NAMES[tab]}
      {hotkey && <span className="text-[#bfa77a]"> [{hotkey}]</span>}
    </span>
  );
}

/**
 * Kniha (web-ui.md – Kniha): Kronika, Svět a Upozornění v jednom standardním dialogu. Záložky
 * jsou ikony v záhlaví (slova jen v popiscích), vybraná je zvýrazněná jako zapnutý přepínač;
 * Svět v odříznuté krajině zašedne s důvodem. Obsah záložky dodá volající (`ChronicleContent`, …).
 */
export function BookPanel({
  tab,
  tabs,
  unread,
  onSelect,
  onClose,
  children,
}: {
  tab: BookTab;
  tabs: BookTabs;
  /** Nepřečtená upozornění – číslo u záložky Upozornění. */
  unread: number;
  onSelect: (tab: BookTab) => void;
  onClose: () => void;
  children: ReactNode;
}): ReactElement {
  const shown = BOOK_TABS.filter(
    (candidate) =>
      candidate === 'notices' || (candidate === 'chronicle' ? tabs.chronicle : tabs.world !== null),
  );
  return (
    <Dialog
      title={BOOK_TAB_NAMES[tab]}
      icon={
        <div role="tablist" aria-label="Kniha" className="mr-1.5 flex items-center gap-1">
          {shown.map((candidate) => {
            const blocked = candidate === 'world' ? (tabs.world?.blocked ?? null) : null;
            return (
              // vybraná záložka bez popisku – po kliknutí má fokus a popisek by zakryl text knihy
              <Tooltip
                key={candidate}
                content={blocked ?? tabTooltip(candidate)}
                off={candidate === tab}
              >
                <button
                  type="button"
                  role="tab"
                  aria-label={BOOK_TAB_NAMES[candidate]}
                  aria-selected={candidate === tab}
                  data-testid={`book-tab-${candidate}`}
                  disabled={blocked !== null}
                  className="hud-icon-button flex h-8 w-9 items-center justify-center"
                  onClick={() => onSelect(candidate)}
                >
                  <img
                    src={TAB_ICONS[candidate]}
                    alt=""
                    width={22}
                    height={22}
                    draggable={false}
                    className="h-[22px] w-[22px]"
                  />
                  {candidate === 'notices' && unread > 0 && (
                    <span
                      data-testid="book-tab-unread"
                      className="absolute top-0 right-0 min-w-[12px] rounded-full bg-[#f3cf86] px-0.5 text-center text-[9px] leading-[12px] font-bold text-[#2b2219] tabular-nums"
                    >
                      {unread}
                    </span>
                  )}
                </button>
              </Tooltip>
            );
          })}
        </div>
      }
      onClose={onClose}
      widthClass="h-[40rem] w-[48rem]"
      testId="book-panel"
      backdropTestId="book-backdrop"
      closeTestId="book-close"
    >
      {children}
    </Dialog>
  );
}
