'use client';

import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  groupTradeGoods,
  previewGroupTrade,
  type GroupTradeView,
  type TradeGood,
  type TradeGoods,
} from '@bohemia/game';
import type { TradeTarget } from '@/lib/expedition-buttons';
import { tradeRefusalText } from '@/lib/group-trade-text';
import { TRADE_GOOD_NAMES } from '@/lib/trade-names';
import { formatCoinPrice, formatInteger } from '@/lib/village-format';
import { Dialog } from './Dialog';
import { Stepper } from './Stepper';
import { Tooltip } from './Tooltip';

// Dialog Obchod skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade –
// Úloha 7): jako výprava na trh (`MarketPanel`) sloupce Dáš / Dostaneš – ceny dne ikonou vah,
// zboží ikonami s čísly, rozdíl v mincích z jádra (`previewGroupTrade` – táž funkce jako krok
// výpravy), slova jen v popiscích; výjimka jsou hlavičky Dáš / Dostaneš. Ceny, nabídku a mince
// rodu ukazuje to, co vrátil server (`groupTradeQuote`); komponenta nic nepočítá sama.

type Side = 'give' | 'want';

/** Krok: kg po deseti, litry a kusy po jedné (poslední krok nahoru doplní do meze). */
const stepOf = (good: TradeGood): number => (TRADE_GOOD_NAMES[good].unit === 'kg' ? 10 : 1);

/** Výběr bez nul. */
function without(goods: TradeGoods, good: TradeGood, value: number): TradeGoods {
  const next = { ...goods };
  if (value > 0) next[good] = value;
  else delete next[good];
  return next;
}

/** Odpověď náhledu: pohled, nebo důvod odmítnutí serveru česky. */
export type GroupTradeAnswer = GroupTradeView | { error: string };

/** Ikona zboží s popiskem názvu. */
function GoodIcon({ good, size }: { good: TradeGood; size: number }): ReactElement {
  const { name, icon } = TRADE_GOOD_NAMES[good];
  return (
    <Tooltip content={name} placement="above">
      <img
        src={`/icons/resources/${icon}.png`}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
      />
    </Tooltip>
  );
}

/** Sloupec s hlavičkou „Dáš“ (ze skupiny ven) / „Dostaneš“ (do skupiny). */
function Column({ side, children }: { side: Side; children: ReactNode }): ReactElement {
  return (
    <div
      className="hud-inset flex max-h-64 min-w-0 flex-1 flex-col gap-1 overflow-y-auto rounded p-1.5"
      role="group"
      aria-label={side === 'give' ? 'Dáš' : 'Dostaneš'}
      data-testid={`group-trade-${side}-column`}
    >
      <h3 className="px-0.5 pb-0.5 text-sm font-semibold whitespace-nowrap text-[#e8cf94]">
        {side === 'give' ? <>→ Dáš</> : <>Dostaneš →</>}
      </h3>
      {children}
    </div>
  );
}

function GoodRow({
  side,
  good,
  value,
  max,
  price,
  onChange,
}: {
  side: Side;
  good: TradeGood;
  value: number;
  max: number;
  price: number;
  onChange: (value: number) => void;
}): ReactElement {
  const { name, unit } = TRADE_GOOD_NAMES[good];
  return (
    <div data-testid={`group-trade-${side}-${good}`} className="flex items-center gap-1.5">
      <GoodIcon good={good} size={24} />
      <Stepper
        testId={`group-trade-${side}-${good}`}
        value={value}
        max={max}
        step={stepOf(good)}
        label={`${name} (${unit})`}
        onChange={onChange}
      />
      <span className="text-xs tabular-nums">
        <Tooltip content={`Cena za ${unit}`} placement="above">
          <span className="flex items-center gap-1" tabIndex={0}>
            {formatCoinPrice(price)}
            <img src="/icons/resources/coin.png" alt="" width={14} height={14} />
          </span>
        </Tooltip>
      </span>
    </div>
  );
}

/**
 * Dialog Obchodu skupiny `target` ve vsi: `loadQuote` se zeptá serveru na ceny a nabídku dne,
 * `onConfirm` pošle příkaz `trade` (s `maxCoins` = vidění cena) a dialog se zavře; důvod odmítnutí
 * kroku výpravy přijde jako upozornění.
 */
export function GroupTrade({
  target,
  loadQuote,
  onConfirm,
  onClose,
}: {
  target: TradeTarget;
  loadQuote: (target: TradeTarget) => Promise<GroupTradeAnswer>;
  onConfirm: (
    order: { give: TradeGoods; wants: TradeGoods; maxCoins: number },
    screen: { x: number; y: number },
  ) => void;
  onClose: () => void;
}): ReactElement {
  const [answer, setAnswer] = useState<GroupTradeAnswer | null>(null);
  const [give, setGive] = useState<TradeGoods>({});
  const [wants, setWants] = useState<TradeGoods>({});
  useEffect(() => {
    let live = true;
    loadQuote(target).then(
      (a) => {
        if (live) setAnswer(a);
      },
      () => {
        if (live) setAnswer({ error: 'Spojení se serverem selhalo.' });
      },
    );
    return () => {
      live = false;
    };
  }, [loadQuote, target]);
  const view = answer !== null && !('error' in answer) ? answer : null;
  const empty = Object.keys(give).length + Object.keys(wants).length === 0;
  const preview = useMemo(
    () => (view === null || empty ? null : previewGroupTrade(view, { give, wants })),
    [view, empty, give, wants],
  );
  const goods = groupTradeGoods();
  const reason =
    view === null
      ? null
      : empty
        ? 'Vyber zboží.'
        : preview && !preview.ok
          ? tradeRefusalText(preview.reason)
          : null;
  const disabled = view === null || preview === null || !preview.ok;
  return (
    <Dialog
      title="Obchod"
      icon={
        <img src="/icons/resources/balance.png" alt="" width={24} height={24} className="h-6 w-6" />
      }
      onClose={onClose}
      widthClass="w-[34rem]"
      testId="group-trade"
    >
      <div className="flex flex-col gap-2 text-[#ecdfc4]">
        {answer !== null && 'error' in answer && (
          <p data-testid="group-trade-error" className="font-semibold text-red-400">
            {answer.error}
          </p>
        )}
        {view !== null && (
          <>
            <div data-testid="group-trade-prices" className="flex flex-wrap items-center gap-2">
              <Tooltip content={`Ceny dne – ${target.name}`} placement="below-right">
                <img src="/icons/resources/balance.png" alt="" width={18} height={18} />
              </Tooltip>
              {goods
                .filter((g) => (view.prices[g] ?? 0) > 0 && (view.sells[g] || view.buys[g]))
                .map((g) => (
                  <span key={g} className="flex items-center gap-1 text-xs tabular-nums">
                    <GoodIcon good={g} size={16} />
                    {formatCoinPrice(view.prices[g] ?? 0)}
                  </span>
                ))}
            </div>
            <div className="flex gap-2">
              <Column side="give">
                {goods
                  .filter((g) => (view.carried[g] ?? 0) > 0 && (view.buys[g] ?? 0) > 0)
                  .map((g) => (
                    <GoodRow
                      key={g}
                      side="give"
                      good={g}
                      value={give[g] ?? 0}
                      max={Math.min(view.carried[g] ?? 0, view.buys[g] ?? 0)}
                      price={view.prices[g] ?? 0}
                      onChange={(v) => setGive((cur) => without(cur, g, v))}
                    />
                  ))}
              </Column>
              <Column side="want">
                {goods
                  .filter((g) => (view.sells[g] ?? 0) > 0)
                  .map((g) => (
                    <GoodRow
                      key={g}
                      side="want"
                      good={g}
                      value={wants[g] ?? 0}
                      max={view.sells[g] ?? 0}
                      price={view.prices[g] ?? 0}
                      onChange={(v) => setWants((cur) => without(cur, g, v))}
                    />
                  ))}
              </Column>
            </div>
            <div className="flex items-center gap-3 whitespace-nowrap">
              {preview?.ok === true && (preview.payCoins > 0 || preview.receiveCoins > 0) && (
                <Tooltip
                  content={preview.payCoins > 0 ? 'Platí rod' : 'Platí ves'}
                  placement="above"
                >
                  <span
                    data-testid="group-trade-diff"
                    data-payer={preview.payCoins > 0 ? 'house' : 'village'}
                    className="flex items-center gap-1 text-sm tabular-nums"
                    tabIndex={0}
                  >
                    <img src="/icons/resources/coin.png" alt="" width={18} height={18} />
                    {preview.payCoins > 0
                      ? `−${formatInteger(preview.payCoins)}`
                      : `+${formatInteger(preview.receiveCoins)}`}
                  </span>
                </Tooltip>
              )}
              <span className="ml-auto">
                <Tooltip
                  placement="above-left"
                  content={
                    reason === null ? (
                      'Obchodovat'
                    ) : (
                      <span className="font-semibold text-red-400">{reason}</span>
                    )
                  }
                >
                  <button
                    type="button"
                    data-testid="group-trade-confirm"
                    aria-label="Obchodovat"
                    disabled={disabled}
                    onClick={(e) => {
                      if (preview === null || !preview.ok) return;
                      onConfirm(
                        { give, wants, maxCoins: preview.payCoins },
                        { x: e.clientX, y: e.clientY },
                      );
                      onClose();
                    }}
                    className="hud-inset h-10 w-10 overflow-hidden rounded disabled:cursor-not-allowed disabled:opacity-45 disabled:grayscale"
                  >
                    <img
                      src="/icons/resources/balance.png"
                      alt=""
                      width={40}
                      height={40}
                      className="h-full w-full"
                    />
                  </button>
                </Tooltip>
              </span>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
