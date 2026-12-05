import type { MouseEvent, ReactElement } from 'react';
import type { PatrolDirection, PatrolSettings, PatrolWay } from '@bohemia/game';
import type { PatrolPanel } from '@/lib/expedition-buttons';
import { Tooltip } from '../Tooltip';
import { ROW, Stat } from './parts';

// Panel hlídky (patrols.md – Co hráč vidí; plán 2026-12-05-patrols – Úloha 8): stojící skupina
// výpravy hlídá cestu dovnitř (ke dvorci vsi mapy) a ven. Jako v 0 A.D. jen ikony s čísly, slova
// v popiscích. Pravidla (kdo projde, kdo platí) má server – tady jen nastavení a jeho odeslání.

/** Řádky panelu po směrech – dovnitř, pak ven. */
const WAYS: readonly PatrolWay[] = ['inward', 'outward'];

/** Popisek závory směru. */
const GUARD_NAMES: Record<PatrolWay, string> = {
  inward: 'Hlídat cestu dovnitř',
  outward: 'Hlídat cestu ven',
};

/** Šipka směru (ke dvorci vsi, nebo od něj). */
function WayMark({ way }: { way: PatrolWay }): ReactElement {
  const arrow = (
    <svg width="12" height="10" viewBox="0 0 12 10" aria-hidden="true" fill="currentColor">
      <path d="M0 3.5h7V0l5 5-5 5V6.5H0Z" />
    </svg>
  );
  return (
    <span className="flex w-10 shrink-0 items-center justify-center gap-0.5 text-[#f3dfb0]">
      {way === 'inward' && arrow}
      <img src="/icons/resources/manor.png" alt="" width={18} height={18} />
      {way === 'outward' && arrow}
    </span>
  );
}

/** Šipka poplatku (klik ±1, Shift ±10). */
function FeeArrow({
  way,
  delta,
  disabled,
  onStep,
}: {
  way: PatrolWay;
  delta: 1 | -1;
  disabled: boolean;
  onStep: (delta: number, e: MouseEvent<HTMLButtonElement>) => void;
}): ReactElement {
  return (
    <button
      type="button"
      data-testid={`patrol-${way}-${delta > 0 ? 'up' : 'down'}`}
      aria-label={delta > 0 ? 'Zvýšit poplatek' : 'Snížit poplatek'}
      disabled={disabled}
      onClick={(e) => {
        onStep(delta * (e.shiftKey ? 10 : 1), e);
        // fokus po kliknutí by držel popisek otevřený
        e.currentTarget.blur();
      }}
      className="hud-icon-button flex h-6 w-6 items-center justify-center text-[#f3dfb0] disabled:cursor-not-allowed disabled:opacity-45"
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="currentColor">
        <path d={delta > 0 ? 'M5 1 9 8H1Z' : 'M5 9 1 2h8Z'} />
      </svg>
    </button>
  );
}

/** Jeden směr: závora, poplatek se šipkami a vlastní lidé. */
function PatrolRow({
  way,
  direction,
  disabled,
  onChange,
}: {
  way: PatrolWay;
  direction: PatrolDirection;
  disabled: boolean;
  onChange: (next: PatrolDirection, e: MouseEvent<HTMLButtonElement>) => void;
}): ReactElement {
  const { blocked, feeCoins, ownPass } = direction;
  const step = (delta: number, e: MouseEvent<HTMLButtonElement>): void => {
    const fee = Math.max(0, feeCoins + delta);
    if (fee !== feeCoins) onChange({ ...direction, feeCoins: fee }, e);
  };
  const ownName = ownPass ? 'Vlastní lidé projdou' : 'Vlastní lidé neprojdou';
  return (
    <div className="flex items-center gap-1.5" data-testid={`patrol-${way}`}>
      <WayMark way={way} />
      <Tooltip content={GUARD_NAMES[way]} placement="above">
        <button
          type="button"
          data-testid={`patrol-${way}-blocked`}
          aria-label={GUARD_NAMES[way]}
          aria-pressed={blocked}
          disabled={disabled}
          onClick={(e) => onChange({ ...direction, blocked: !blocked }, e)}
          className="hud-icon-button h-8 w-8 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <img
            src={`/icons/resources/${blocked ? 'village-closed' : 'village-open'}.png`}
            alt=""
            width={64}
            height={64}
            className="h-full w-full"
          />
        </button>
      </Tooltip>
      <FeeArrow
        way={way}
        delta={-1}
        disabled={disabled || !blocked || feeCoins <= 0}
        onStep={step}
      />
      <Tooltip content="Poplatek za průchod (Shift ±10)" placement="above">
        <span className="flex w-12 shrink-0 items-center gap-1 whitespace-nowrap" tabIndex={0}>
          <img
            src="/icons/resources/coin.png"
            alt=""
            width={20}
            height={20}
            {...(blocked ? {} : { className: 'opacity-45 grayscale' })}
          />
          <span data-testid={`patrol-${way}-fee`} className="text-sm font-semibold tabular-nums">
            {feeCoins}
          </span>
        </span>
      </Tooltip>
      <FeeArrow way={way} delta={1} disabled={disabled || !blocked} onStep={step} />
      <Tooltip content={ownName} placement="above">
        <button
          type="button"
          data-testid={`patrol-${way}-own`}
          aria-label={ownName}
          aria-pressed={blocked && ownPass}
          disabled={disabled || !blocked}
          onClick={(e) => onChange({ ...direction, ownPass: !ownPass }, e)}
          className="hud-icon-button relative h-8 w-8 disabled:cursor-not-allowed disabled:opacity-45 disabled:grayscale"
        >
          <img
            src="/icons/resources/family.png"
            alt=""
            width={64}
            height={64}
            className="h-full w-full"
          />
          {!ownPass && (
            <svg
              viewBox="0 0 32 32"
              aria-hidden="true"
              className="absolute inset-0 h-full w-full text-red-500"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="round"
            >
              <path d="M7 7 25 25M25 7 7 25" />
            </svg>
          )}
        </button>
      </Tooltip>
    </div>
  );
}

/**
 * Dva řádky hlídky (dovnitř, ven): závora (přepínač `blocked`), poplatek s mincí a šipkami (klik
 * ±1, Shift ±10, nejméně 0) a vlastní lidé (přepínač `ownPass`). Poplatek a vlastní lidé platí jen
 * v hlídaném směru – jinak zašedlé. Změna pošle celé nové nastavení (`onChange`).
 */
export function PatrolRows({
  settings,
  onChange,
  disabled = false,
}: {
  settings: PatrolSettings;
  onChange: (next: PatrolSettings, screen: { x: number; y: number }) => void;
  disabled?: boolean;
}): ReactElement {
  return (
    <div className="flex flex-col gap-1">
      {WAYS.map((way) => (
        <PatrolRow
          key={way}
          way={way}
          direction={settings[way]}
          disabled={disabled}
          onChange={(next, e) =>
            onChange({ ...settings, [way]: next }, { x: e.clientX, y: e.clientY })
          }
        />
      ))}
    </div>
  );
}

/**
 * Panel hlídky vybrané stojící skupiny: řádky hlídky (`PatrolRows`), počet lidí hlídky a pod nimi
 * letošní mýto domovské vsi – zaplatili, otočili se, vybráno mincí (jen ves scény).
 */
export function PatrolSection({ patrol }: { patrol: PatrolPanel }): ReactElement {
  return (
    <div className="flex flex-col gap-1" data-testid="patrol-panel">
      <PatrolRows settings={patrol.settings} onChange={patrol.set} disabled={patrol.busy} />
      <div className={ROW}>
        <Stat icon="people" name="Lidé hlídky" testId="patrol-people">
          {patrol.people}
        </Stat>
        {patrol.toll && (
          <>
            <Stat icon="cart" name="Letos zaplatili mýto" testId="patrol-toll-paid">
              {patrol.toll.paid}
            </Stat>
            <Stat icon="walk" name="Letos se kvůli mýtu otočili" testId="patrol-toll-turned">
              {patrol.toll.turned}
            </Stat>
            <Stat icon="myto" name="Letos vybráno mýta (mince)" testId="patrol-toll-coins">
              {patrol.toll.coins}
            </Stat>
          </>
        )}
      </div>
    </div>
  );
}
