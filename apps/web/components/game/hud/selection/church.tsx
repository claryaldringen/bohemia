'use client';

import { useState, type ReactElement } from 'react';
import type { ChurchWork, MasonCraft } from '@bohemia/game';
import type { SelectionDetails } from '@/lib/selection-details';
import { formatInteger } from '@/lib/village-format';
import { useRightDenied } from '../rights';
import { logsText } from '../StructureUseButtons';
import { Tooltip } from '../Tooltip';
import { Commands, ExitButton, ROW, SetFireButton, Stat, type ForeignBuilding } from './parts';

/** Druhy práce na kostele v pořadí stavby – ikona a popisek (churches.md – Stavba). */
export const CHURCH_WORK_LABELS: readonly { work: ChurchWork; src: string; name: string }[] = [
  { work: 'quarry', src: '/icons/resources/stone.png', name: 'Lámání kamene a vápence' },
  { work: 'sand', src: '/icons/resources/sand.png', name: 'Kopání písku' },
  { work: 'lime', src: '/icons/resources/lime.png', name: 'Pálení vápna' },
  { work: 'foundation', src: '/icons/resources/fort-moat.png', name: 'Základy' },
  { work: 'walls', src: '/icons/house/mason-mason.png', name: 'Zdi' },
  { work: 'roof', src: '/icons/build/tesar.png', name: 'Krov a střecha' },
  { work: 'decor', src: '/icons/house/mason-plasterer.png', name: 'Výzdoba' },
];

/** Ikona a název mistra huti, který chybí (stavba jeho oboru stojí). */
const MASTER: Record<MasonCraft, { src: string; name: string }> = {
  builder: { src: '/icons/house/mason-builder.png', name: 'Stavbyvedoucí' },
  limeBurner: { src: '/icons/house/mason-limeburner.png', name: 'Vápeník' },
  stonemason: { src: '/icons/house/mason-stonemason.png', name: 'Kameník' },
  mason: { src: '/icons/house/mason-mason.png', name: 'Zedník' },
  plasterer: { src: '/icons/house/mason-plasterer.png', name: 'Štukatér' },
};

/** Ikona tlačítka Postavit střechu – krov a střecha (jako druh práce `roof`). */
const ROOF_ICON = '/icons/build/tesar.png';

/** Popisek Postavit střechu: „Postavit střechu – 74 čd a 25 klád“. */
export function newRoofLabel(roof: { manDays: number; logs: number }): string {
  return `Postavit střechu – ${formatInteger(Math.ceil(roof.manDays))} čd a ${logsText(roof.logs)}`;
}

/**
 * Postavit střechu vyhořelého kostela (plán 2026-12-10-church-attack, Otázka 5): ikona, cena
 * v popisku, důvod, proč nejde (`blocked`, chybějící právo `build`), u kurzoru. Dokud akce běží,
 * stojí (dvojklik by poslal dva pokyny).
 */
function NewRoofButton({
  churchId,
  roof,
  onRoof,
}: {
  churchId: number;
  roof: { manDays: number; logs: number; blocked: string | null };
  onRoof: (churchId: number) => Promise<void>;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const denied = useRightDenied('build') ?? roof.blocked;
  return (
    <Tooltip content={newRoofLabel(roof)} denied={denied} placement="above">
      <button
        type="button"
        data-testid="church-new-roof"
        aria-label="Postavit střechu"
        disabled={busy || denied !== null}
        aria-busy={busy}
        onClick={() => {
          if (busy) return;
          setBusy(true);
          void onRoof(churchId).finally(() => setBusy(false));
        }}
        className="hud-icon-button h-9 w-9 disabled:opacity-40"
      >
        <img src={ROOF_ICON} alt="" width={64} height={64} className="h-full w-full" />
      </button>
    </Tooltip>
  );
}

/** Ikona Zapálit – plameny u kůlů (postup Vypálit), jako u ostatních staveb. */
const BURN_ICON = '/icons/resources/assault-fire.png';

/**
 * Zapálit střechu kostela (demolition.md – Rozebrat a Zapálit): ikona, popisek, důvod u kurzoru;
 * dokud akce běží, stojí.
 */
function BurnChurchButton({
  churchId,
  blocked,
  onBurn,
}: {
  churchId: number;
  blocked: string | null;
  onBurn: (churchId: number) => Promise<void>;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const denied = useRightDenied('build') ?? blocked;
  return (
    <Tooltip
      content="Zapálit – střecha shoří, oheň může přeskočit na domy"
      denied={denied}
      placement="above"
    >
      <button
        type="button"
        data-testid="church-burn"
        aria-label="Zapálit"
        disabled={busy || denied !== null}
        aria-busy={busy}
        onClick={() => {
          if (busy) return;
          setBusy(true);
          void onBurn(churchId).finally(() => setBusy(false));
        }}
        className="hud-icon-button h-9 w-9 disabled:opacity-40"
      >
        <img src={BURN_ICON} alt="" width={64} height={64} className="h-full w-full" />
      </button>
    </Tooltip>
  );
}

/**
 * Kostel a staveniště kostela (churches.md – Stavba, Co kostel dává): u staveniště postup po
 * druzích práce (ikona a %; u nové střechy jen krov a střecha) a stojí-li, ikona chybějícího mistra
 * červeně; vždy kapacita lodí a hroby na hřbitůvku, u dostavěného kostela kněz. Rozestavěný kostel
 * jde zrušit (panel). Lidé výprav hráče v kostele (groups.md, řádek 55 – garrison v 0 A.D.; plán
 * 2026-12-10-church-attack, Úloha 11): ikona s počtem a Vyjít (`onExitChurch` – důvod odmítnutí
 * u tlačítka). Vyhořelý kostel: Postavit střechu (Úloha 13 – `onRoofChurch`).
 */
export function ChurchBody({
  details,
  onExitChurch,
  onRoofChurch,
  onBurnChurch,
  foreign,
}: {
  details: Extract<SelectionDetails, { kind: 'church' }>;
  /** Kostel cizí vsi: Zapálit, je-li k dispozici (`ExpeditionView.atHand`); chybí – vlastní kostel. */
  foreign?: ForeignBuilding | undefined;
  /** Vyjít – lidé v kostele vyjdou na dveře (`useExpeditionOrders`); chybí – tlačítko není. */
  onExitChurch?: ((churchId: number, screen: { x: number; y: number }) => void) | undefined;
  /** Postavit střechu vyhořelého kostela (server action); chybí – tlačítko není. */
  onRoofChurch?: ((churchId: number) => Promise<void>) | undefined;
  /** Zapálit střechu kostela (server action); chybí – tlačítko není. */
  onBurnChurch?: ((churchId: number) => Promise<void>) | undefined;
}): ReactElement {
  const { site } = details;
  const missing = site?.blocked ? MASTER[site.blocked] : null;
  const exit = details.inside !== undefined && onExitChurch !== undefined;
  const roof = details.newRoof !== undefined && onRoofChurch !== undefined;
  const burn = details.burn !== undefined && onBurnChurch !== undefined;
  // nová střecha vyhořelého kostela – jiná práce není
  const works = site?.roofOnly
    ? CHURCH_WORK_LABELS.filter(({ work }) => work === 'roof')
    : CHURCH_WORK_LABELS;
  const body = (
    <div className="flex min-w-0 flex-col justify-center gap-1.5">
      {site && (
        <div className={ROW} data-testid="selection-church-work">
          {works.map(({ work, src, name }) => (
            <Stat key={work} src={src} name={name} testId={`selection-church-work-${work}`}>
              {Math.floor(site.work[work] * 100)} %
            </Stat>
          ))}
        </div>
      )}
      <div className={ROW}>
        {missing && (
          <Tooltip
            content={`Chybí mistr: ${missing.name} – práce jeho oboru stojí`}
            placement="above"
          >
            <span
              className="flex shrink-0 items-center gap-1 font-semibold text-red-400"
              data-testid="selection-church-blocked"
              tabIndex={0}
            >
              <img src={missing.src} alt="" width={20} height={20} />!
            </span>
          </Tooltip>
        )}
        <Stat icon="people" name="Vejde se lidí" testId="selection-church-capacity">
          {formatInteger(details.capacity)}
        </Stat>
        {details.built && (
          <Stat
            icon="people"
            name="Pokrytí vsi – kolik lidí se vejde do kostelů s knězem"
            testId="selection-church-coverage"
          >
            {Math.round(details.coverage * 100)} %
          </Stat>
        )}
        <Stat
          src="/icons/build/hrbitov.png"
          name={`Hroby na hřbitůvku (obsazené / celkem) – volných ${formatInteger(Math.max(0, details.graves.total - details.graves.used))}`}
          testId="selection-church-graves"
        >
          {formatInteger(details.graves.used)} / {formatInteger(details.graves.total)}
        </Stat>
        {details.priest !== undefined && (
          <Stat
            src="/icons/house/priest.png"
            name={details.priest ? 'Kněz kostela' : 'Kostel nemá kněze'}
            alert={!details.priest}
            testId="selection-church-priest"
          >
            {details.priest ? 1 : 0}
          </Stat>
        )}
        {details.inside !== undefined && (
          <Stat
            src="/icons/war/alarm-people.png"
            name="Lidé v kostele"
            testId="selection-church-inside"
          >
            {formatInteger(details.inside)}
          </Stat>
        )}
      </div>
    </div>
  );
  const fire = foreign?.atHand === true;
  if (!exit && !roof && !burn && !fire) return body;
  return (
    <div className="hud-split">
      {body}
      <Commands>
        {roof && (
          <NewRoofButton churchId={details.id} roof={details.newRoof!} onRoof={onRoofChurch!} />
        )}
        {burn && (
          <BurnChurchButton
            churchId={details.id}
            blocked={details.burn!.blocked}
            onBurn={onBurnChurch!}
          />
        )}
        {foreign && (
          <SetFireButton foreign={foreign} building={{ kind: 'church', churchId: details.id }} />
        )}
        {exit && (
          <ExitButton testId="church-exit" onExit={(screen) => onExitChurch!(details.id, screen)} />
        )}
      </Commands>
    </div>
  );
}
