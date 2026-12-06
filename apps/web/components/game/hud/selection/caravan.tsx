import { useState, type ReactElement } from 'react';
import type { CaravanPanel } from '@/lib/caravan-panel';
import { TRADE_GOOD_NAMES } from '@/lib/trade-names';
import { formatInteger } from '@/lib/village-format';
import { useRightDenied } from '../rights';
import { Tooltip } from '../Tooltip';

// Panel karavany (markets.md – Dálkové karavany, Panel karavany; Martin 6. 12. 2026): kdo to je,
// lidé, vozy, zvířata, co vezou a kam jdou – ikony s čísly, slova jen v popiscích. Cizí karavana je
// jen přehled bez tlačítek („Proč by u cizí karavany bylo tlačítko útok, když jí nemůžu udílet
// rozkazy?“). U výpravy tvé vsi, která jde ven, tlačítko Domů (trade.md – Jak je postavené, Návrat
// výpravy; Martin 6. 12. 2026: „U výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“).

/** Popisek tlačítka Domů – výprava se otočí a vrátí se se vším, co nese. */
export const CARAVAN_HOME_LABEL = 'Domů – výprava se otočí a vrátí se se vším, co nese';

/** Ikona portrétu a popisek podle toho, kdo jde. */
export const CARAVAN_WHO: Record<CaravanPanel['who'], { icon: string; name: string }> = {
  merchants: { icon: 'merchants', name: 'Cizí kupci' },
  own: { icon: 'cart', name: 'Výprava tvé vsi' },
  other: { icon: 'people', name: 'Lidé jiné vsi' },
};

function Count({
  icon,
  label,
  value,
  testId,
}: {
  icon: string;
  label: string;
  value: number;
  testId: string;
}): ReactElement {
  return (
    <Tooltip content={label}>
      <span className="flex items-center gap-1" data-testid={testId}>
        <img src={icon} alt="" width={20} height={20} />
        {formatInteger(value)}
      </span>
    </Tooltip>
  );
}

/** Kam jdou – popisek a ikona (ves se zastávkou / cíl, domů, ven ze světa). */
function destination(to: NonNullable<CaravanPanel['to']>): { icon: string; label: string } {
  if (to.kind === 'home') return { icon: '/icons/war/alarm-return.png', label: 'Jdou domů' };
  if (to.kind === 'out') return { icon: '/icons/house/passage.png', label: 'Jdou ven ze světa' };
  return { icon: '/icons/house/banner.png', label: `Jdou do vsi ${to.name}` };
}

/**
 * Tlačítko Domů (ikona jako Domů u skupiny výpravy) – právo `trade`; odmítnutí serveru u kurzoru
 * v popisku (`Tooltip.denied`), jako u ostatních akcí.
 */
function TurnHomeButton({
  expeditionId,
  onTurnHome,
}: {
  expeditionId: number;
  onTurnHome: (expeditionId: number) => Promise<string | null>;
}): ReactElement {
  const denied = useRightDenied('trade');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  return (
    <Tooltip content={CARAVAN_HOME_LABEL} denied={denied ?? refusal} placement="above">
      <button
        type="button"
        data-testid="caravan-home-order"
        aria-label="Domů"
        aria-disabled={denied !== null}
        disabled={busy}
        className={`hud-icon-button h-9 w-9 ${denied === null ? '' : 'opacity-40'}`}
        onClick={() => {
          if (denied !== null || busy) return;
          setBusy(true);
          setRefusal(null);
          void onTurnHome(expeditionId)
            .then(setRefusal)
            .finally(() => setBusy(false));
        }}
      >
        <img
          src="/icons/war/alarm-return.png"
          alt=""
          width={64}
          height={64}
          className="h-full w-full"
        />
      </button>
    </Tooltip>
  );
}

export function CaravanBody({
  details,
  onTurnHome,
}: {
  details: CaravanPanel;
  /** Tlačítko Domů – výprava vsi se otočí (server action); vrací důvod odmítnutí, nebo null. */
  onTurnHome?: ((expeditionId: number) => Promise<string | null>) | undefined;
}): ReactElement {
  const to = details.to ? destination(details.to) : null;
  return (
    <div data-testid="caravan-panel" className="flex flex-col gap-1 text-sm text-[#f3dfb0]">
      {details.home !== null && (
        <Tooltip content="Ves, odkud jdou">
          <span className="flex items-center gap-1" data-testid="caravan-home">
            <img src="/icons/house/banner.png" alt="" width={20} height={20} />
            {details.home}
          </span>
        </Tooltip>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Count
          icon="/icons/resources/people.png"
          label="Lidé"
          value={details.people}
          testId="caravan-people"
        />
        <Count
          icon="/icons/resources/cart.png"
          label="Vozy"
          value={details.carts}
          testId="caravan-carts"
        />
        <Count
          icon="/icons/resources/ox.png"
          label="Zvířata"
          value={details.animals}
          testId="caravan-animals"
        />
      </div>
      {details.goods.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-testid="caravan-goods">
          {details.goods.map(({ good, amount }) => (
            <Tooltip key={good} content={`Vezou – ${TRADE_GOOD_NAMES[good].name}`}>
              <span className="flex items-center gap-1">
                <img
                  src={`/icons/resources/${TRADE_GOOD_NAMES[good].icon}.png`}
                  alt=""
                  width={20}
                  height={20}
                />
                {formatInteger(amount)}
              </span>
            </Tooltip>
          ))}
        </div>
      )}
      {to && (
        <Tooltip content={to.label}>
          <span className="flex items-center gap-1" data-testid="caravan-to">
            <img src={to.icon} alt="" width={20} height={20} />
            {details.to?.kind === 'village' ? details.to.name : null}
          </span>
        </Tooltip>
      )}
      {details.turnable !== undefined && onTurnHome && (
        <div className="flex items-center gap-2">
          <TurnHomeButton expeditionId={details.turnable} onTurnHome={onTurnHome} />
        </div>
      )}
    </div>
  );
}
