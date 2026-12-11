/**
 * Zásoby zboží vsi v panelu dvorce: kůže, kožešiny, med a vosk se svíčkami (hides-honey.md), zlato a šperky (gold.md),
 * mince a zbroj (markets.md – Rozhodnutí plánu 4, bod 12).
 */
import { type ReactElement } from 'react';
import { ARMS_ORDER_GOODS, COIN_GOOD, type CandlesSummary, type WaresView } from '@bohemia/game';
import { TRADE_GOOD_NAMES } from '@/lib/trade-names';
import { formatFactor, formatGrams, formatInteger } from '@/lib/village-format';
import { FaithCross } from '../BaptizeButton';
import { ROW, Stat } from './parts';

/**
 * Gramy, jak je panel ukáže – na desetiny (`formatGrams`); zlato a šperky pod 0,05 g by ukázaly „0“,
 * takže se nevykreslí (gold.md – Mince 2,4 g, bod 4: zásoba má setiny, rozhraní desetiny).
 */
const shownGrams = (grams: number): number => Math.round(grams * 10) / 10;

const goodLook = (good: keyof typeof TRADE_GOOD_NAMES): { icon: string; name: string } => ({
  icon: TRADE_GOOD_NAMES[good].icon,
  name: TRADE_GOOD_NAMES[good].name,
});

/**
 * Popisek vosku se svíčkami (hides-honey.md – Spotřeba vosku – svíčky): pod „Vosk“ jen ikony s čísly
 * – kříž víry kg/rok kostelů s knězem, dvorec kg/rok – a když vosk na příští den nestačí, červeně
 * „chybí“ (jako víno na přijímání – `WineTooltip`).
 */
function WaxTooltip({ candles }: { candles: CandlesSummary }): ReactElement {
  const church = Math.round(candles.churchKgPerYear);
  const manor = Math.round(candles.manorKgPerYear);
  return (
    <span className="flex flex-col gap-0.5">
      <span>Vosk</span>
      {church > 0 && (
        <span data-testid="wares-wax-church" className="flex items-center gap-1 tabular-nums">
          <FaithCross size={16} className="h-4 w-4" />
          {formatInteger(church)} kg/rok
        </span>
      )}
      {manor > 0 && (
        <span data-testid="wares-wax-manor" className="flex items-center gap-1 tabular-nums">
          <img src="/icons/resources/manor.png" alt="" width={16} height={16} />
          {formatInteger(manor)} kg/rok
        </span>
      )}
      {candles.missing && (
        <span data-testid="wares-wax-missing" className="font-semibold text-red-400">
          Vosk na svíčky chybí
        </span>
      )}
    </span>
  );
}

/**
 * Čtyři ikony zboží s čísly a k nim mince a každý druh zbroje, který ves má. Zboží se samými nulami,
 * mince ani zbroj s nulou ani zlato a šperky, které by na desetiny byly 0 (`shownGrams`), se
 * nevykreslí – ves jen s mincemi ukáže jen je. Chybí-li vosk na svíčky (`candles.missing`), vosk se
 * ukáže i se zásobou 0 a číslo je červeně (hides-honey.md – Spotřeba vosku – svíčky).
 */
export function WaresStock({
  wares,
  candles,
}: {
  wares: WaresView | null;
  /** Svíčky vsi (`VillageView.candles`); chybí = ves vosk na svíčky nepotřebuje. */
  candles?: CandlesSummary | undefined;
}): ReactElement | null {
  const missing = candles?.missing === true;
  if (!wares && !missing) return null;
  const {
    hides,
    furs,
    sheepFurs,
    honeyKg,
    waxKg,
    smallHides,
    coins = 0,
    arms = {},
    goldG = 0,
    jewelleryG = 0,
    jewelleryFactor,
  } = wares ?? { hides: 0, furs: 0, sheepFurs: 0, honeyKg: 0, waxKg: 0 };
  const anyWares = hides + furs + honeyKg + waxKg > 0;
  const pieces = [
    {
      id: 'gold',
      icon: 'gold',
      count: shownGrams(goldG),
      text: formatGrams(goldG),
      name: `Zlato – ${formatGrams(goldG)} g`,
    },
    {
      id: 'jewellery',
      icon: 'jewellery',
      count: shownGrams(jewelleryG),
      text: formatGrams(jewelleryG),
      name: `Šperky – zlato a mince za ${jewelleryFactor === undefined ? '' : formatFactor(jewelleryFactor)}násobek, ještě pro ${formatGrams(jewelleryG)} g`,
    },
    { id: COIN_GOOD, count: coins, text: formatInteger(coins), ...goodLook(COIN_GOOD) },
    ...ARMS_ORDER_GOODS.map((good) => ({
      id: good,
      count: arms[good] ?? 0,
      text: formatInteger(arms[good] ?? 0),
      ...goodLook(good),
    })),
  ].filter(({ count }) => count > 0);
  if (!anyWares && !missing && pieces.length === 0) return null;
  const hideName =
    smallHides === undefined ? 'Kůže' : `Kůže – v přepočtu na skot, z toho malých ${smallHides}`;
  return (
    <div className={ROW} data-testid="selection-wares">
      {anyWares && (
        <>
          <Stat icon="hide" name={hideName} testId="wares-hides">
            {hides}
          </Stat>
          <Stat icon="fur" name={`Kožešiny – ovčí ${sheepFurs}`} testId="wares-furs">
            {furs}
          </Stat>
          <Stat icon="honey" name="Med" testId="wares-honey">
            {honeyKg}
          </Stat>
        </>
      )}
      {(anyWares || missing) && (
        <Stat
          icon="wax"
          name={candles ? <WaxTooltip candles={candles} /> : 'Vosk'}
          testId="wares-wax"
          alert={missing}
        >
          {waxKg}
        </Stat>
      )}
      {pieces.map(({ id, icon, name, text }) => (
        <Stat key={id} icon={icon} name={name} testId={`wares-${id}`}>
          {text}
        </Stat>
      ))}
    </div>
  );
}
