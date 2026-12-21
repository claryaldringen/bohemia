'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { BOOK_TAB_NAMES, BOOK_TABS, type BookTab, type BookTabs } from '@/lib/book';
import { PANEL_HOTKEYS } from '@/lib/panel-keys';
import { Tooltip } from './Tooltip';

const TAB_ICONS: Readonly<Record<BookTab, string>> = {
  notices: '/icons/resources/bell.png',
  chronicle: '/icons/resources/chronicle.png',
  world: '/icons/resources/world.png',
  house: '/icons/house/banner.png',
  // štít jako u řádku Vazalové
  vassals: '/icons/house/shield.png',
  // zkřížené oštěpy jako u války v liště
  war: '/icons/house/spears.png',
  // panské sídlo jako u vsi v obchodu
  domain: '/icons/resources/manor.png',
  // brk – zpráva provozovateli
  contact: '/icons/house/pen.png',
};

/** Barva látkového jazýčku záložky (návrh Clauda). */
const TAB_COLORS: Readonly<Record<BookTab, string>> = {
  notices: '#8f3a2e',
  chronicle: '#2f5d7a',
  world: '#3f6b3a',
  house: '#6a3f86',
  vassals: '#4a5a86',
  domain: '#5a6b2e',
  war: '#7a5a24',
  contact: '#3a6b6b',
};

/** Mezera mezi sloupci = hřbet; musí odpovídat `column-gap` v `.book-flow` (3,5 rem). */
const GUTTER_PX = 56;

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

/** Počet rozloženích (levá + pravá stránka), na které obsah teče, podle rozměrů sloupců. */
export function spreadCount(scrollWidth: number, clientWidth: number): number {
  if (clientWidth <= 0) return 1;
  return Math.max(1, Math.round((scrollWidth + GUTTER_PX) / (clientWidth + GUTTER_PX)));
}

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/**
 * Kniha (web-ui.md – Kniha): Upozornění, Kronika, Svět, Rod, Vazalové, Doména, Válka a Kontakt jako samostatná
 * obrazovka přes celé okno – kožené desky, dvě stránky se hřbetem uprostřed a barevné záložky na
 * pravém okraji (ikona, jméno v popisku, počítadla). Obsah záložky teče ze sloupce levé stránky do
 * sloupce pravé a dál na další rozložení; listuje se šipkami u okraje, klávesami ←/→ a kolečkem,
 * dole je číslo stránky. Krajina pod knihou se nekreslí (`onOpenChange` – scéna se pozastaví);
 * Svět v odříznuté krajině zašedne s důvodem. Obsah záložky dodá volající (`NoticesPanel`, …,
 * `FamilyPanel`, `VassalsPanel`, `WarPanel`).
 */
export function BookPanel({
  tab,
  tabs,
  unread,
  vassals,
  waiting,
  onSelect,
  onClose,
  onOpenChange,
  closeOnEscape = true,
  children,
}: {
  tab: BookTab;
  tabs: BookTabs;
  /** Nepřečtená upozornění – číslo u záložky Upozornění. */
  unread: number;
  /** Počet vazalů – číslo u štítu záložky Vazalové. */
  vassals: number;
  /** Čekající věci rodu – pečeť s číslem u záložky Vazalové. */
  waiting: number;
  onSelect: (tab: BookTab) => void;
  onClose: () => void;
  /** Kniha se otevřela (true) nebo zmizela (false) – volající pozastaví a obnoví scénu pod ní. */
  onOpenChange?: (open: boolean) => void;
  /**
   * Esc zavře knihu; false – nad knihou leží dialog z rodu (Odvody, Odúmrť), Esc patří napřed jemu.
   */
  closeOnEscape?: boolean;
  children: ReactNode;
}): ReactElement {
  // chybějící záložky (kronika bez živé vsi, svět u správce) se nekreslí; upozornění, rod,
  // vazalové a válka vždy
  const shown = BOOK_TABS.filter((candidate) =>
    candidate === 'chronicle' ? tabs.chronicle : candidate !== 'world' || tabs.world !== null,
  );
  const flowRef = useRef<HTMLDivElement>(null);
  const [spread, setSpread] = useState(0);
  const [spreads, setSpreads] = useState(1);

  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });
  useEffect(() => {
    onOpenChangeRef.current?.(true);
    return () => onOpenChangeRef.current?.(false);
  }, []);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  /** Přepočte počet rozloženích (obsah se změnil nebo okno změnilo velikost). */
  const measure = useCallback((): void => {
    const el = flowRef.current;
    if (!el) return;
    const count = spreadCount(el.scrollWidth, el.clientWidth);
    setSpreads(count);
    setSpread((current) => {
      const next = Math.min(current, count - 1);
      if (next !== current) el.scrollLeft = next * (el.clientWidth + GUTTER_PX);
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    measure();
    const el = flowRef.current;
    if (!el) return;
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    resize?.observe(el);
    const mutation = new MutationObserver(measure);
    mutation.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      resize?.disconnect();
      mutation.disconnect();
    };
  }, [measure, tab]);

  // jiná záložka začíná na první stránce
  useLayoutEffect(() => {
    setSpread(0);
    if (flowRef.current) flowRef.current.scrollLeft = 0;
  }, [tab]);

  const turn = useCallback((delta: number): void => {
    const el = flowRef.current;
    if (!el) return;
    const count = spreadCount(el.scrollWidth, el.clientWidth);
    setSpread((current) => {
      const next = Math.max(0, Math.min(count - 1, current + delta));
      el.scrollLeft = next * (el.clientWidth + GUTTER_PX);
      return next;
    });
  }, []);

  const turnRef = useRef(turn);
  useEffect(() => {
    turnRef.current = turn;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (typing(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === 'Escape') {
        if (!closeOnEscape) return;
        // zachytávací fáze – klávesy vsi (Esc zruší výběr) stisk nedostanou
        event.stopPropagation();
        onCloseRef.current();
      } else if (event.code === 'ArrowRight' || event.code === 'ArrowLeft') {
        event.stopPropagation();
        event.preventDefault();
        turnRef.current(event.code === 'ArrowRight' ? 1 : -1);
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [closeOnEscape]);

  // listování kolečkem – jeden zub = jedno rozložení, krátká prodleva proti setrvačnosti trackpadu
  const lastWheel = useRef(0);
  const onWheel = (event: React.WheelEvent): void => {
    const now = performance.now();
    if (Math.abs(event.deltaY) < 4 || now - lastWheel.current < 350) return;
    lastWheel.current = now;
    turn(event.deltaY > 0 ? 1 : -1);
  };

  const turnButton = (delta: -1 | 1): ReactElement => {
    const disabled = delta < 0 ? spread <= 0 : spread >= spreads - 1;
    const label = delta < 0 ? 'Předchozí stránka' : 'Další stránka';
    return (
      <Tooltip content={`${label} (${delta < 0 ? '←' : '→'})`} placement="above">
        <button
          type="button"
          aria-label={label}
          data-testid={delta < 0 ? 'book-prev' : 'book-next'}
          disabled={disabled}
          className="book-turn flex h-8 items-center justify-center"
          onClick={() => turn(delta)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-6 w-6"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={delta < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
          </svg>
        </button>
      </Tooltip>
    );
  };

  return (
    <div
      data-hud-block
      data-testid="book-backdrop"
      className="book-desk fixed inset-0 z-40 flex items-center justify-center"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={BOOK_TAB_NAMES[tab]}
        data-testid="book-panel"
        tabIndex={-1}
        className="book-cover relative flex flex-col p-4 text-[#ecdfc4] outline-none"
        style={{ width: 'min(calc(100vw - 9rem), 1500px)', height: 'calc(100vh - 3rem)' }}
      >
        {/* záložky vyčnívají z pravého okraje desek */}
        <div
          role="tablist"
          aria-label="Kniha"
          className="absolute top-10 left-full flex flex-col gap-2"
        >
          {shown.map((candidate) => {
            const blocked = candidate === 'world' ? (tabs.world?.blocked ?? null) : null;
            return (
              // vybraná záložka bez popisku – po kliknutí má fokus a popisek by zakryl text knihy
              <Tooltip
                key={candidate}
                content={blocked ?? tabTooltip(candidate)}
                placement="left"
                off={candidate === tab}
              >
                <button
                  type="button"
                  role="tab"
                  aria-label={BOOK_TAB_NAMES[candidate]}
                  aria-selected={candidate === tab}
                  data-testid={`book-tab-${candidate}`}
                  disabled={blocked !== null}
                  className="book-tab"
                  style={{ backgroundColor: TAB_COLORS[candidate] }}
                  onClick={() => onSelect(candidate)}
                >
                  <img
                    src={TAB_ICONS[candidate]}
                    alt=""
                    width={24}
                    height={24}
                    draggable={false}
                    className="h-6 w-6 drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]"
                  />
                  {candidate === 'vassals' && (
                    <span
                      data-testid="house-vassal-count"
                      className="absolute right-1 bottom-0.5 text-[11px] leading-none font-semibold tabular-nums"
                    >
                      {vassals}
                    </span>
                  )}
                  {candidate === 'vassals' && waiting > 0 && (
                    <span
                      data-testid="book-tab-waiting"
                      className="absolute top-0.5 right-1 flex items-center"
                    >
                      <img src="/icons/house/seal.png" alt="" width={12} height={12} />
                      <span className="text-[10px] font-bold tabular-nums">{waiting}</span>
                    </span>
                  )}
                  {candidate === 'notices' && unread > 0 && (
                    <span
                      data-testid="book-tab-unread"
                      className="absolute top-0.5 right-1 min-w-[14px] rounded-full bg-[#f3cf86] px-0.5 text-center text-[10px] leading-[14px] font-bold text-[#2b2219] tabular-nums"
                    >
                      {unread}
                    </span>
                  )}
                </button>
              </Tooltip>
            );
          })}
        </div>

        <div className="book-pages relative flex min-h-0 flex-1 flex-col px-12 pt-3 pb-2">
          <div className="book-spine" aria-hidden />
          {/* nadpis kapitoly jen na levé stránce (Martin 11. 12. 2026) – sloupce jako stránky pod ním:
              levá, hřbet (`GUTTER_PX`), pravá s křížkem */}
          <div className="relative z-10 grid grid-cols-[1fr_3.5rem_1fr] items-center pb-2">
            <h2
              data-testid="book-title"
              className="text-center book-title font-serif text-xl leading-7 tracking-wide"
            >
              {BOOK_TAB_NAMES[tab]}
            </h2>
            <span aria-hidden />
            <div className="flex justify-end">
              <Tooltip content="Zavřít (Esc)" placement="below-left">
                <button
                  type="button"
                  aria-label="Zavřít"
                  data-testid="book-close"
                  className="hud-icon-button flex h-7 w-7 items-center justify-center"
                  onClick={onClose}
                >
                  <img
                    src="/icons/house/cross.png"
                    alt=""
                    width={12}
                    height={12}
                    draggable={false}
                  />
                </button>
              </Tooltip>
            </div>
          </div>
          {/* písmo běžné velikosti – větší plocha má ukázat víc textu (Martin 11. 12. 2026) */}
          <div className="relative z-10 min-h-0 flex-1" onWheel={onWheel}>
            <div
              ref={flowRef}
              data-testid="book-content"
              // Doména je jedna tabulka přes oba listy – bez sloupců, svisle se posouvá
              className={`book-flow absolute inset-0 ${tab === 'domain' ? 'book-flow-wide' : ''}`}
              onScroll={(event) => {
                // Playwright a posun fokusu mohou odvinout stránku samy – číslo stránky doladí
                const el = event.currentTarget;
                setSpread(Math.round(el.scrollLeft / (el.clientWidth + GUTTER_PX)));
              }}
            >
              {children}
            </div>
          </div>
          <div className="relative z-10 flex items-center justify-between pt-1">
            {turnButton(-1)}
            <span
              data-testid="book-page-number"
              className="book-pagenum font-serif text-sm tabular-nums"
            >
              {spread * 2 + 1}–{spread * 2 + 2}
              <span className="opacity-60"> / {spreads * 2}</span>
            </span>
            {turnButton(1)}
          </div>
        </div>
      </section>
    </div>
  );
}
