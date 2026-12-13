'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { DomainSpareMode, DomainVillageSpare, MacroSpare } from '@bohemia/game';
import {
  BUNDLE_SLOTS,
  bundleValue,
  formatAmount,
  type BundleSlot,
  type TermIcon,
} from '@/lib/terms-view';
import { TermIconImg } from './TermsForm';
import { Tooltip } from './Tooltip';

// Záložka Doména (Martin 13. 12. 2026: „Zobrazuj tam pouze přebytek, ale za to u všech komodit.“
// – „Ať tam je na to přepínač. A roztáhni tu tabulku tak, ať jsou jednotlivé položky nad sebou
// a hezky se to odečítá.“ – „některé vsi měly záporný přebytek“): tabulka přes obě strany knihy,
// sloupce = komodity (ikona v záhlaví, název v popisku), řádky = sídla a dole řádek součtu po
// dávkách pánům. Schodek je záporné číslo červeně. Jako v 0 A.D. ikony s čísly, slova jen
// v popiscích. Přepínač nahoře: zásoba nad pojistku × roční přebytek (ten se zatím nepočítá –
// buňky jsou pomlčky). Výhled se načte při otevření záložky a při přepnutí režimu.

/** Výhled domény: součet po dávkách pánům a řádky sídel; `null` = režim se zatím nepočítá. */
export interface DomainSpareView {
  mode: DomainSpareMode;
  spare: MacroSpare | null;
  villages: DomainVillageSpare[];
}

const FAILED = 'Přebytek domény se nepodařilo načíst.';
const PENDING = 'Počítá se.';

/** Počet komodit na jedné straně knihy – tabulka se rozdělí na dva bloky se záhlavím ikon. */
const PER_PAGE = 8;

const MODES: readonly { mode: DomainSpareMode; icon: TermIcon; label: string }[] = [
  { mode: 'stock', icon: { set: 'resources', name: 'sheaves' }, label: 'Zásoba nad pojistku' },
  { mode: 'yearly', icon: { set: 'resources', name: 'date' }, label: 'Roční přebytek' },
];

/** Záložka Doména – obsah záložky knihy; `load` vrátí výhled v daném režimu, nebo null (selhání). */
export function DomainPanel({
  load,
}: {
  load: (mode: DomainSpareMode) => Promise<DomainSpareView | null>;
}): ReactElement {
  const [mode, setMode] = useState<DomainSpareMode>('stock');
  const [view, setView] = useState<DomainSpareView | null>(null);
  const [failed, setFailed] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let current = true;
    setFailed(false);
    void loadRef.current(mode).then((result) => {
      if (!current) return;
      if (result) setView(result);
      else setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [mode]);

  // tabulka patří k režimu, který je právě vybraný (při přepnutí se načítá nový výhled)
  const shown = view && view.mode === mode ? view : null;
  const blocks = [BUNDLE_SLOTS.slice(0, PER_PAGE), BUNDLE_SLOTS.slice(PER_PAGE)];
  return (
    <div data-testid="domain-panel">
      <div className="flex items-center gap-1 pb-2" role="group" aria-label="Režim přehledu">
        {MODES.map((m) => (
          <Tooltip key={m.mode} content={<span className="whitespace-nowrap">{m.label}</span>}>
            <button
              type="button"
              data-testid="domain-mode"
              data-mode={m.mode}
              aria-label={m.label}
              aria-pressed={mode === m.mode}
              onClick={() => setMode(m.mode)}
              className={`rounded border px-1.5 py-1 ${
                mode === m.mode
                  ? 'border-[#f3cf86] bg-white/20'
                  : 'border-transparent opacity-60 hover:opacity-100'
              }`}
            >
              <TermIconImg icon={m.icon} size={28} />
            </button>
          </Tooltip>
        ))}
      </div>
      {failed && (
        <span data-testid="domain-error" className="block pb-1 text-xs text-red-400">
          {FAILED}
        </span>
      )}
      {!shown && !failed && (
        <div className="py-4 text-center text-sm opacity-70" aria-busy>
          …
        </div>
      )}
      {shown &&
        blocks.map((slots, index) => (
          <DomainTable
            key={index}
            view={shown}
            slots={slots}
            // druhý blok začíná na pravé straně knihy
            className={index > 0 ? 'break-before-column' : ''}
          />
        ))}
    </div>
  );
}

/** Jeden blok tabulky (jedna strana knihy): záhlaví ikon, řádky sídel a řádek součtu. */
function DomainTable({
  view,
  slots,
  className,
}: {
  view: DomainSpareView;
  slots: readonly BundleSlot[];
  className: string;
}): ReactElement {
  return (
    <table
      data-testid="domain-table"
      className={`w-full table-fixed break-inside-avoid border-collapse text-sm tabular-nums ${className}`}
    >
      <colgroup>
        <col style={{ width: '5.5rem' }} />
        {slots.map((s) => (
          <col key={s.key} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th />
          {slots.map((s) => (
            <th key={s.key} data-slot={s.key} className="px-0.5 pb-1 text-right font-normal">
              <Tooltip
                placement="below"
                block
                content={<span className="whitespace-nowrap">{s.label}</span>}
              >
                <span
                  tabIndex={0}
                  aria-label={s.label}
                  className="flex w-full items-center justify-end"
                >
                  <TermIconImg icon={s.icon} size={24} />
                </span>
              </Tooltip>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {view.villages.map((v) => (
          <tr key={v.villageId} data-testid="domain-village-row" data-village={v.villageId}>
            <th scope="row" className="py-0.5 pr-1 text-left font-normal">
              <Tooltip block content={<span className="whitespace-nowrap">{v.name}</span>}>
                <span tabIndex={0} aria-label={v.name} className="flex min-w-0 items-center gap-1">
                  <TermIconImg icon={{ set: 'resources', name: 'manor' }} size={20} />
                  <span className="truncate">{v.name}</span>
                </span>
              </Tooltip>
            </th>
            {slots.map((s) => (
              <Cell
                key={s.key}
                slot={s}
                spare={v.spare}
                what="sídlo"
                prefix={`Přebytek sídla ${v.name}`}
              />
            ))}
          </tr>
        ))}
        <tr data-testid="domain-total-row" className="border-t border-white/20">
          <th scope="row" className="pt-1 pr-1 text-left font-normal">
            <Tooltip
              block
              content={<span className="whitespace-nowrap">Doména po dávkách pánům</span>}
            >
              <span tabIndex={0} aria-label="Doména" className="flex items-center gap-1">
                <TermIconImg icon={{ set: 'house', name: 'scales' }} size={20} />
              </span>
            </Tooltip>
          </th>
          {slots.map((s) => (
            <Cell
              key={s.key}
              slot={s}
              spare={view.spare}
              what="doména po dávkách pánům"
              prefix="Přebytek domény"
              total
            />
          ))}
        </tr>
      </tbody>
    </table>
  );
}

/** Buňka jedné komodity: číslo zarovnané vpravo (schodek červeně, nula ztlumená), nebo pomlčka. */
function Cell({
  slot,
  spare,
  what,
  prefix,
  total = false,
}: {
  slot: BundleSlot;
  spare: MacroSpare | null;
  what: string;
  prefix: string;
  total?: boolean;
}): ReactElement {
  if (!spare) {
    return (
      <td className={`px-0.5 text-right ${total ? 'pt-1' : 'py-0.5'}`}>
        <Tooltip
          block
          content={
            <span className="whitespace-nowrap">
              {slot.label} – {PENDING}
            </span>
          }
        >
          <span
            tabIndex={0}
            aria-label={`${prefix}: ${slot.label.toLowerCase()} – ${PENDING}`}
            data-testid="domain-spare-item"
            data-slot={slot.key}
            data-pending
            className="block w-full text-right opacity-40"
          >
            –
          </span>
        </Tooltip>
      </td>
    );
  }
  const value = bundleValue(spare, slot.key);
  const amount = `${formatAmount(value)}${slot.unit ? ` ${slot.unit}` : ''}`;
  const tone = value < 0 ? 'text-red-400' : value === 0 ? 'opacity-50' : '';
  return (
    <td className={`px-0.5 text-right ${total ? 'pt-1' : 'py-0.5'}`}>
      <Tooltip
        block
        content={
          <span className="whitespace-nowrap">
            {slot.label} – {value < 0 ? 'schodek' : 'přebytek'} ({what})
          </span>
        }
      >
        <span
          tabIndex={0}
          aria-label={`${prefix}: ${slot.label.toLowerCase()} ${amount}`}
          data-testid="domain-spare-item"
          data-slot={slot.key}
          data-negative={value < 0 ? '' : undefined}
          className={`block w-full text-right ${tone}`}
        >
          {formatAmount(value)}
        </span>
      </Tooltip>
    </td>
  );
}
