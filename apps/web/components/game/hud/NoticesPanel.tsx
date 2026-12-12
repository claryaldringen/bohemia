'use client';

import type { ReactElement } from 'react';
import type { ActionNotice } from '@/lib/action-notices';
import type { NoticePage } from '@/lib/notice-page';
import { Tooltip } from './Tooltip';

/**
 * Záložka Upozornění knihy (absence.md – Návrat, web-ui.md – Kniha): uložená upozornění mezi hráči
 * od nejnovějších, s herním datem; nová od posledního otevření zvýrazněná. Upozornění je ze své
 * podstaty text; ovládání jen ikonami s popiskem. Starší se načítají po stránkách (`onOlder`);
 * okno, křížek a Esc dává kniha (`BookPanel`). Nad nimi stavy vsi, které čekají na hráče, dokud
 * trvají (`villageActionNotices` – absence.md, Upozornění jen to, na co je potřeba reagovat); klik
 * na stav s panelem ho otevře (`onAction`).
 */
export function NoticesPanel({
  page,
  highlightAfter,
  loading,
  error,
  onOlder,
  actions = [],
  onAction,
}: {
  /** Načtená upozornění; null – první stránka se teprve načítá. */
  page: NoticePage | null;
  /** Upozornění s větším `id` jsou nová. */
  highlightAfter: number;
  loading: boolean;
  error: string | null;
  onOlder: () => void;
  /** Stavy vsi k reakci – nad uloženými upozorněními, dokud trvají. */
  actions?: readonly ActionNotice[];
  /** Klik na stav s panelem (`open`). */
  onAction?: (action: ActionNotice) => void;
}): ReactElement {
  return (
    <div data-testid="notices-panel">
      {actions.length > 0 && (
        <ul data-testid="notices-now" className="flex flex-col gap-1 pb-2">
          {actions.map((action) => {
            const tone =
              action.tone === 'warn' ? 'border-[#f3cf86] text-[#f3cf86]' : 'border-[#f3cf86]/40';
            const text = (
              <>
                {action.text}
                {action.count !== undefined && (
                  <span className="pl-1 tabular-nums opacity-70">({action.count})</span>
                )}
              </>
            );
            return (
              <li
                key={action.key}
                data-testid="notice-action"
                data-kind={action.kind}
                className={`rounded-sm border-l-2 px-1.5 py-0.5 text-sm leading-snug ${tone}`}
              >
                {action.open !== null && onAction ? (
                  <button
                    type="button"
                    data-testid="notice-action-open"
                    className="w-full cursor-pointer text-left underline-offset-2 hover:underline"
                    onClick={() => onAction(action)}
                  >
                    {text}
                  </button>
                ) : (
                  <span>{text}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p data-testid="notices-error" className="pb-2 text-sm text-red-400">
          {error}
        </p>
      )}
      {!page ? (
        <div className="py-2 text-center text-sm opacity-70" aria-busy>
          …
        </div>
      ) : (
        <div className="min-h-0 overflow-y-auto pr-1" data-testid="notices-list">
          <ol className="flex flex-col gap-1 py-1">
            {page.items.map((item) => {
              const fresh = item.id > highlightAfter;
              return (
                <li
                  key={item.id}
                  data-testid="notice-entry"
                  data-kind={item.kind}
                  data-unread={fresh}
                  className={`flex flex-col rounded-sm border-l-2 px-1.5 py-0.5 text-sm leading-snug ${
                    fresh ? 'border-[#f3cf86] bg-[#f3cf86]/10' : 'border-transparent'
                  }`}
                >
                  <span className="text-xs whitespace-nowrap opacity-70">{item.dateLabel}</span>
                  <span>{item.text}</span>
                </li>
              );
            })}
          </ol>
          {page.olderThan !== null && (
            <div className="flex justify-center py-1">
              <Tooltip content="Starší upozornění">
                <button
                  type="button"
                  aria-label="Starší upozornění"
                  data-testid="notices-older"
                  disabled={loading}
                  className="hud-icon-button flex h-7 w-9 items-center justify-center disabled:opacity-40"
                  onClick={onOlder}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 8l6 6 6-6" />
                    <path d="M6 13l6 6 6-6" opacity={0.5} />
                  </svg>
                </button>
              </Tooltip>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
