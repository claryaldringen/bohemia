'use client';

import type { ReactElement } from 'react';
import { Tooltip } from './Tooltip';

/** Jak hráč opevnění kreslí – obvod navržený hrou, nebo čára bod po bodu. */
export type FortDraw = 'loop' | 'line';

const DRAW_MODES: readonly { id: FortDraw; name: string; path: string }[] = [
  // uzavřená smyčka
  {
    id: 'loop',
    name: 'Obvod kolem vsi',
    path: 'M12 4c5 0 8 3 8 7.5S17 20 12 20s-8-4-8-8.5S7 4 12 4z',
  },
  // lomená čára s body
  { id: 'line', name: 'Čára od srázu k srázu', path: 'M3.5 17.5 9 8l6 7.5 5.5-9' },
];

/**
 * Panel při úpravě opevnění z bodů (fortifications.md – Obvod, Kreslení čáry): dvě ikony způsobu
 * kreslení (obvod navržený hrou / čára bod po bodu – `draw`; bez nich úsek od brány k bráně)
 * a ikona kladiva, která položí stavbu jako Enter. Neprošlý návrh – kladivo zašedlé s důvodem
 * v popisku (UI jako 0 A.D. – slova jen v popisku).
 */
export function FortConfirm({
  reason,
  draw = null,
  onDraw,
  onConfirm,
}: {
  /** Proč obvod nejde položit; null – projde. */
  reason: string | null;
  /** Zvolený způsob kreslení; null – volba tu není. */
  draw?: FortDraw | null;
  onDraw?: (draw: FortDraw) => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <div
      className="hud-panel fixed bottom-2 left-1/2 z-20 flex -translate-x-1/2 gap-1.5 p-1.5"
      data-hud-block
    >
      {draw !== null
        ? DRAW_MODES.map((mode) => (
            <Tooltip key={mode.id} content={mode.name} placement="above">
              <button
                type="button"
                data-testid={`fort-mode-${mode.id}`}
                aria-label={mode.name}
                aria-pressed={draw === mode.id}
                onClick={() => onDraw?.(mode.id)}
                className={`hud-icon-button h-9 w-9 ${draw === mode.id ? 'ring-2 ring-amber-300' : 'opacity-70'}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  width={28}
                  height={28}
                  className="m-auto h-7 w-7"
                  fill="none"
                  stroke="#ecdfc4"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d={mode.path} />
                  {mode.id === 'line' ? (
                    <>
                      <circle cx={3.5} cy={17.5} r={1.6} fill="#ecdfc4" />
                      <circle cx={9} cy={8} r={1.6} fill="#ecdfc4" />
                      <circle cx={15} cy={15.5} r={1.6} fill="#ecdfc4" />
                      <circle cx={20.5} cy={6.5} r={1.6} fill="#ecdfc4" />
                    </>
                  ) : null}
                </svg>
              </button>
            </Tooltip>
          ))
        : null}
      <Tooltip content="Postavit opevnění (Enter)" denied={reason} placement="above">
        <button
          type="button"
          data-testid="fort-confirm"
          aria-label="Postavit opevnění"
          aria-disabled={reason !== null}
          onClick={() => {
            if (reason === null) onConfirm();
          }}
          className={`hud-icon-button h-9 w-9 ${reason === null ? '' : 'opacity-40'}`}
        >
          <img
            src="/icons/resources/labor.png"
            alt=""
            width={28}
            height={28}
            className="m-auto h-7 w-7"
          />
        </button>
      </Tooltip>
    </div>
  );
}
