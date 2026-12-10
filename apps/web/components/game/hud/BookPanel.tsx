'use client';

import type { ReactElement, ReactNode } from 'react';
import { BOOK_TAB_NAMES, BOOK_TABS, type BookTab, type BookTabs } from '@/lib/book';
import { PANEL_HOTKEYS } from '@/lib/panel-keys';
import { Dialog } from './Dialog';
import { Tooltip } from './Tooltip';

/** Zvětšení obsahu knihy – okno je o stejný poměr větší (40 × 48 rem → 48 × 58 rem). */
const BOOK_ZOOM = 1.2;

const TAB_ICONS: Readonly<Record<BookTab, string>> = {
  notices: '/icons/resources/bell.png',
  chronicle: '/icons/resources/chronicle.png',
  world: '/icons/resources/world.png',
  house: '/icons/house/banner.png',
};

/** Popisek záložky – u Kroniky a Upozornění se zkratkou (J, U). */
function tabTooltip(tab: BookTab): ReactNode {
  const hotkey = tab === 'chronicle' || tab === 'notices' ? PANEL_HOTKEYS[tab].label : null;
  return (
    <span className="whitespace-nowrap">
      {BOOK_TAB_NAMES[tab]}
      {hotkey && <span className="text-[#bfa77a]"> [{hotkey}]</span>}
    </span>
  );
}

/**
 * Kniha (web-ui.md – Kniha): Upozornění, Kronika, Svět a Rod a vazalové v jednom standardním
 * dialogu. Záložky jsou ikony v záhlaví (slova jen v popiscích), vybraná je zvýrazněná jako zapnutý
 * přepínač; Svět v odříznuté krajině zašedne s důvodem. U Upozornění číslo nepřečtených, u rodu
 * počet vazalů a pečeť s čekajícími věcmi. Obsah záložky dodá volající (`NoticesPanel`, …).
 */
export function BookPanel({
  tab,
  tabs,
  unread,
  vassals,
  waiting,
  onSelect,
  onClose,
  closeOnEscape = true,
  children,
}: {
  tab: BookTab;
  tabs: BookTabs;
  /** Nepřečtená upozornění – číslo u záložky Upozornění. */
  unread: number;
  /** Počet vazalů – číslo u praporu záložky Rod a vazalové. */
  vassals: number;
  /** Čekající věci rodu – pečeť s číslem u záložky Rod a vazalové. */
  waiting: number;
  onSelect: (tab: BookTab) => void;
  onClose: () => void;
  /**
   * Esc zavře knihu; false – nad knihou leží dialog z rodu (Odvody, Odúmrť), Esc patří napřed jemu.
   */
  closeOnEscape?: boolean;
  children: ReactNode;
}): ReactElement {
  // chybějící záložky (kronika bez živé vsi, svět u správce) se nekreslí; upozornění a rod vždy
  const shown = BOOK_TABS.filter((candidate) =>
    candidate === 'chronicle' ? tabs.chronicle : candidate !== 'world' || tabs.world !== null,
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
                  className={`hud-icon-button flex h-8 items-center justify-center ${candidate === 'house' ? 'gap-0.5 px-1.5' : 'w-9'}`}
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
                  {candidate === 'house' && (
                    <span
                      data-testid="house-vassal-count"
                      className="self-end pb-px text-[11px] leading-none font-semibold tabular-nums"
                    >
                      {vassals}
                    </span>
                  )}
                  {candidate === 'house' && waiting > 0 && (
                    <span
                      data-testid="book-tab-waiting"
                      className="absolute top-0 right-0 flex items-center"
                    >
                      <img src="/icons/house/seal.png" alt="" width={11} height={11} />
                      <span className="text-[9px] font-bold tabular-nums">{waiting}</span>
                    </span>
                  )}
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
      closeOnEscape={closeOnEscape}
      widthClass="h-[48rem] w-[58rem]"
      testId="book-panel"
      backdropTestId="book-backdrop"
      closeTestId="book-close"
    >
      {/* obsah knihy o pětinu větší (písmo i ikony), ať se v ní líp čte – Martin 10. 12. 2026 */}
      <div data-testid="book-content" style={{ zoom: BOOK_ZOOM }}>
        {children}
      </div>
    </Dialog>
  );
}
