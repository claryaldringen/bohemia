'use client';

import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  goodsWeightKg,
  groupTradeGoods,
  isPeopleGood,
  previewGroupTrade,
  TRADE_GOODS,
  type CraftRaw,
  type GroupTradeView,
  type PartyTakeView,
  type TradeGood,
  type TradeGoods,
} from '@bohemia/game';
import type { TradeTarget } from '@/lib/expedition-buttons';
import { tradeRefusalText } from '@/lib/group-trade-text';
import { RAW_NAMES, TRADE_GOOD_NAMES } from '@/lib/trade-names';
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
  return <NamedIcon {...TRADE_GOOD_NAMES[good]} size={size} />;
}

/** Ikona s popiskem názvu (zboží i surovina dílny). */
function NamedIcon({
  name,
  icon,
  size,
}: {
  name: string;
  icon: string;
  size: number;
}): ReactElement {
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
  const { unit } = TRADE_GOOD_NAMES[good];
  return (
    <ItemRow
      side={side}
      id={good}
      meta={TRADE_GOOD_NAMES[good]}
      step={stepOf(good)}
      value={value}
      max={max}
      onChange={onChange}
    >
      <span className="text-xs tabular-nums">
        <Tooltip content={`Cena za ${unit}`} placement="above">
          <span className="flex items-center gap-1" tabIndex={0}>
            {formatCoinPrice(price)}
            <img src="/icons/resources/coin.png" alt="" width={14} height={14} />
          </span>
        </Tooltip>
      </span>
    </ItemRow>
  );
}

/** Řádek položky: ikona, krokovač a (u obchodu) cena; `id` je zboží nebo klíč suroviny. */
function ItemRow({
  side,
  id,
  meta,
  step,
  value,
  max,
  onChange,
  children,
}: {
  side: Side;
  id: string;
  meta: { name: string; unit: string; icon: string };
  step: number;
  value: number;
  max: number;
  onChange: (value: number) => void;
  children?: ReactNode;
}): ReactElement {
  return (
    <div data-testid={`group-trade-${side}-${id}`} className="flex items-center gap-1.5">
      <NamedIcon name={meta.name} icon={meta.icon} size={24} />
      <Stepper
        testId={`group-trade-${side}-${id}`}
        value={value}
        max={max}
        step={step}
        label={`${meta.name} (${meta.unit})`}
        onChange={onChange}
      />
      {children}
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
  onTake,
  onClose,
}: {
  target: TradeTarget;
  loadQuote: (target: TradeTarget) => Promise<GroupTradeAnswer>;
  onConfirm: (
    order: { give: TradeGoods; wants: TradeGoods; maxCoins: number },
    screen: { x: number; y: number },
  ) => void;
  /** Potvrzení odvozu (cíl s `take` – ves ve válce): pošle `take-goods`. */
  onTake?: (order: { wants: TradeGoods; raw?: CraftRaw }, screen: { x: number; y: number }) => void;
  onClose: () => void;
}): ReactElement {
  const [answer, setAnswer] = useState<GroupTradeAnswer | null>(null);
  const [give, setGive] = useState<TradeGoods>({});
  const [wants, setWants] = useState<TradeGoods>({});
  useEffect(() => {
    if (target.take !== undefined) return; // odvoz se na ceny neptá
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
  if (target.take !== undefined && onTake !== undefined) {
    return <TakeDialog take={target.take} onTake={onTake} onClose={onClose} />;
  }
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

/** Co se z odvozu vejde: nic, nebo důvod (jako `no-room` kroku výpravy). */
const TAKE_NO_ROOM = 'Skupina to neunese.';

/**
 * Odvoz vybavení budov vsi ve válce (plán Dobývání budov – Úloha 11; building-capture.md – Vybavení
 * budovy): Dáš je prázdná (odvoz nic neplatí ani nedává), Dostaneš je vybavení k dispozici – zboží
 * i suroviny dílen s ikonami – a volné místo skupiny. Co a kolik se opravdu odveze, rozhodne krok
 * výpravy nad stavem vsi; dialog jen sestaví objednávku.
 */
function TakeDialog({
  take,
  onTake,
  onClose,
}: {
  take: PartyTakeView;
  onTake: (order: { wants: TradeGoods; raw?: CraftRaw }, screen: { x: number; y: number }) => void;
  onClose: () => void;
}): ReactElement {
  const [wants, setWants] = useState<TradeGoods>({});
  const [raw, setRaw] = useState<CraftRaw>({});
  const goods = TRADE_GOODS.filter((g) => !isPeopleGood(g) && (take.atHand.goods[g] ?? 0) > 0);
  const rawKeys = (Object.keys(RAW_NAMES) as (keyof CraftRaw)[]).filter(
    (k) => (take.atHand.raw?.[k] ?? 0) > 0,
  );
  const empty = Object.keys(wants).length + Object.keys(raw).length === 0;
  const weight = goodsWeightKg(wants, raw);
  const tooHeavy = weight > take.room + 1e-9;
  const reason = empty ? 'Vyber, co odvézt.' : tooHeavy ? TAKE_NO_ROOM : null;
  return (
    <Dialog
      title="Odvoz"
      icon={
        <img src="/icons/resources/cart.png" alt="" width={24} height={24} className="h-6 w-6" />
      }
      onClose={onClose}
      widthClass="w-[34rem]"
      testId="group-trade"
    >
      <div className="flex flex-col gap-2 text-[#ecdfc4]" data-testid="group-take">
        <div className="flex gap-2">
          <Column side="give">{null}</Column>
          <Column side="want">
            {goods.map((g) => (
              <ItemRow
                key={g}
                side="want"
                id={g}
                meta={TRADE_GOOD_NAMES[g]}
                step={stepOf(g)}
                value={wants[g] ?? 0}
                max={take.atHand.goods[g] ?? 0}
                onChange={(v) => setWants((cur) => without(cur, g, v))}
              />
            ))}
            {rawKeys.map((k) => (
              <ItemRow
                key={k}
                side="want"
                id={k}
                meta={RAW_NAMES[k]}
                step={RAW_NAMES[k].unit === 'kg' ? 10 : 1}
                value={raw[k] ?? 0}
                max={take.atHand.raw?.[k] ?? 0}
                onChange={(v) =>
                  setRaw((cur) => {
                    const next = { ...cur };
                    if (v > 0) next[k] = v;
                    else delete next[k];
                    return next;
                  })
                }
              />
            ))}
          </Column>
        </div>
        <div className="flex items-center gap-3 whitespace-nowrap">
          <Tooltip content="Volné místo (kg)" placement="above">
            <span
              data-testid="group-take-room"
              className="flex items-center gap-1 text-sm tabular-nums"
              tabIndex={0}
            >
              <img src="/icons/resources/cart.png" alt="" width={18} height={18} />
              {formatInteger(Math.floor(take.room))}
            </span>
          </Tooltip>
          <span className="ml-auto">
            <Tooltip
              placement="above-left"
              content={
                reason === null ? (
                  'Odvézt'
                ) : (
                  <span className="font-semibold text-red-400">{reason}</span>
                )
              }
            >
              <button
                type="button"
                data-testid="group-trade-confirm"
                aria-label="Odvézt"
                disabled={reason !== null}
                onClick={(e) => {
                  if (reason !== null) return;
                  onTake(
                    { wants, ...(Object.keys(raw).length > 0 ? { raw } : {}) },
                    { x: e.clientX, y: e.clientY },
                  );
                  onClose();
                }}
                className="hud-inset h-10 w-10 overflow-hidden rounded disabled:cursor-not-allowed disabled:opacity-45 disabled:grayscale"
              >
                <img
                  src="/icons/resources/cart.png"
                  alt=""
                  width={40}
                  height={40}
                  className="h-full w-full"
                />
              </button>
            </Tooltip>
          </span>
        </div>
      </div>
    </Dialog>
  );
}
