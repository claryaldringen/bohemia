'use client';

import { useState, type ReactElement } from 'react';
import type { UsableStructure } from '@bohemia/game';
import type { StructureUseView } from '@/lib/village-view-types';
import { formatDecimal, plural } from '@/lib/village-format';
import { CancelConstructionButton } from './RelocationControls';
import { useRightDenied } from './rights';
import { Tooltip } from './Tooltip';
import { Bar } from './selection/parts';

// Opustit, rozebrat, zapálit a vrátit stavbu (demolition.md – Rozhraní, Rozebrat a Zapálit; Martin
// 12. 12. 2026: „Místo zbourat budou u každé stavby dvě tlačítka – rozebrat a zapálit.“): ikony
// v panelu vybrané stavby jako v 0 A.D. – slova jen v popisku, důvod, proč nejde, u kurzoru.
// V provozu Opustit + Rozebrat + Zapálit, opuštěná Vrátit + Rozebrat + Zapálit, bouraná jen Zrušit.
// Rozebrat jen tam, kde se vrací materiál; dvorec a kamenný most nemají ani jedno.

export type StructureUseAction = 'abandon' | 'demolish' | 'burn' | 'restore';

/** Akce panelu nad stavbou – server actions; hotovo, až se vrátí. */
export interface StructureUseActions {
  onStructureUse?: (
    action: StructureUseAction,
    structure: UsableStructure,
    id: number,
  ) => Promise<void>;
  /** Zruší rozestavěnou stavbu – tady bourání (stavba zůstane opuštěná). */
  onCancelConstruction?: (constructionId: number) => Promise<void>;
}

const ICONS: Record<StructureUseAction, string> = {
  abandon: '/icons/resources/abandon-structure.png',
  demolish: '/icons/resources/demolish.png',
  // plameny u kůlů (postup Vypálit) – pochodeň v ikonách není
  burn: '/icons/resources/assault-fire.png',
  restore: '/icons/resources/restore.png',
};

const NAMES: Record<StructureUseAction, string> = {
  abandon: 'Opustit',
  demolish: 'Rozebrat',
  burn: 'Zapálit',
  restore: 'Vrátit',
};

/** Klády v popisku: „1 kláda“, „3 klády“, „5 klád“. */
export function logsText(logs: number): string {
  return `${logs} ${plural(logs, 'kláda', 'klády', 'klád')}`;
}

/** Člověkodny v popisku: „7,5“, „5“. */
function laborText(manDays: number): string {
  return formatDecimal(manDays, 1).replace(/,0$/, '');
}

/** Popisek Rozebrat: „Rozebrat – 7,5 čd, 2 klády zpět na hromadu“ (bez klád „bez klád“). */
export function demolishLabel(cost: { laborManDays: number; logs: number }): string {
  const logs = cost.logs > 0 ? `${logsText(cost.logs)} zpět na hromadu` : 'bez klád';
  return `Rozebrat – ${laborText(cost.laborManDays)} čd, ${logs}`;
}

/**
 * Popisek Zapálit: hořlavá „Zapálit – shoří, oheň může přeskočit na domy“, nehořlavá
 * „Zapálit – zničit za 5 čd, nic se nevrátí“.
 */
export function burnLabel(cost: NonNullable<StructureUseView['burn']>): string {
  if (cost.fire) return 'Zapálit – shoří, oheň může přeskočit na domy';
  return `Zapálit – zničit za ${laborText(cost.laborManDays)} čd, nic se nevrátí`;
}

const LABELS: Record<Exclude<StructureUseAction, 'demolish' | 'burn'>, string> = {
  abandon: 'Opustit – stavba se přestane používat a začne chátrat',
  restore: 'Vrátit – stavba se zase bude používat',
};

/**
 * Tlačítka Opustit / Rozebrat / Zapálit / Vrátit vybrané stavby. Dokud akce běží, stojí všechna (`busy`) –
 * dvojklik by poslal dva pokyny. Důvod stavby (`use.block` – obyvatelé nemají kam jít…)
 * a chybějící právo `build` je zašední s důvodem u kurzoru.
 */
export function StructureUseButtons({
  use,
  onStructureUse,
  onCancelConstruction,
}: { use: StructureUseView } & StructureUseActions): ReactElement {
  const [busy, setBusy] = useState(false);
  const rightDenied = useRightDenied('build');
  if (use.demolishing !== null) {
    return (
      <CancelConstructionButton
        constructionId={use.demolishing.constructionId}
        onCancel={onCancelConstruction}
      />
    );
  }
  const run = (action: StructureUseAction): void => {
    if (!onStructureUse || busy) return;
    setBusy(true);
    void onStructureUse(action, use.structure, use.id).finally(() => setBusy(false));
  };
  const button = (
    action: StructureUseAction,
    label: string,
    block: string | null,
  ): ReactElement => {
    const denied = rightDenied ?? block;
    return (
      <Tooltip key={action} content={label} denied={denied} placement="above">
        <button
          type="button"
          data-testid={`structure-${action}`}
          aria-label={NAMES[action]}
          disabled={busy || !onStructureUse || denied !== null}
          aria-busy={busy}
          onClick={() => run(action)}
          className="hud-icon-button h-7 w-7 shrink-0 disabled:opacity-40"
        >
          <img src={ICONS[action]} alt="" width={20} height={20} className="m-auto h-5 w-5" />
        </button>
      </Tooltip>
    );
  };
  // Rozebrat jen tam, kde se vrací materiál; Zapálit všude kromě dvorce a kamenného mostu
  const remove = (
    <>
      {use.demolition && button('demolish', demolishLabel(use.demolition), use.block)}
      {use.burn && button('burn', burnLabel(use.burn), use.burnBlock)}
    </>
  );
  // hřbitov se neopouští – jen Zapálit (zaorat), smí-li zmizet (christianity.md); most také
  // (bridges.md – Kdo smí most zničit: přeseknout, kamenný ne)
  if (use.structure === 'cemetery' || use.structure === 'bridge') return remove;
  // obydlí se neopouští (Martin 12. 12. 2026 – „U domů zrušíme tlačítko opustit – teď už je
  // zbytečné.“); Vrátit zůstává domu, který někdo opustil dřív
  if (use.structure === 'dwelling' && use.state !== 'abandoned') return remove;
  return (
    <>
      {use.state === 'abandoned'
        ? button('restore', LABELS.restore, null)
        : button('abandon', LABELS.abandon, use.block)}
      {remove}
    </>
  );
}

/** Průběh bourání v těle panelu bourané stavby (prázdné, když se nebourá). */
export function DemolitionBar({ use }: { use: StructureUseView | undefined }): ReactElement | null {
  if (!use?.demolishing) return null;
  const name = use.demolishing.destroy ? 'Ničení' : 'Rozebírání';
  return <Bar value={use.demolishing.progress} name={name} testId="selection-demolition" />;
}
