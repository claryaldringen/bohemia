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
// v popiscích. Přepínač nahoře: zásoba nad pojistku × roční přebytek – přírůstek zásob vsí za rok
// (Martin 13. 12. 2026: „Dej tam select s jednotlivými roky – třeba 50 let zpátky.“ – „prostě
// spočítej přírůstek obce za rok“); letošek je přírůstek zatím. Výhled se načte při otevření
// záložky, při přepnutí režimu a při výběru roku.

/**
 * Výhled domény: součet a řádky sídel; `null` = za vybraný rok nejsou záznamy. Roční režim nese
 * vybraný rok `year` a letošní rok `currentYear`.
 */
export interface DomainSpareView {
  mode: DomainSpareMode;
  spare: MacroSpare | null;
  villages: DomainVillageSpare[];
  year?: number;
  currentYear?: number;
}

const FAILED = 'Přebytek domény se nepodařilo načíst.';
const NO_RECORDS = 'Za tento rok nejsou záznamy.';
/** Kolik let před letoškem nabízí výběr roku (Martin 13. 12. 2026: „třeba 50 let zpátky“). */
const YEARS_BACK = 50;

const MODES: readonly { mode: DomainSpareMode; icon: TermIcon; label: string }[] = [
  { mode: 'stock', icon: { set: 'resources', name: 'sheaves' }, label: 'Zásoba nad pojistku' },
  { mode: 'yearly', icon: { set: 'resources', name: 'date' }, label: 'Roční přebytek' },
];

/**
 * Záložka Doména – obsah záložky knihy; `load` vrátí výhled v daném režimu (v ročním režimu za rok
 * `year`, chybí = letošek), nebo null (selhání).
 */
export function DomainPanel({
  load,
}: {
  load: (mode: DomainSpareMode, year?: number) => Promise<DomainSpareView | null>;
}): ReactElement {
  const [mode, setMode] = useState<DomainSpareMode>('stock');
  /** Vybraný rok ročního režimu; null = letošek. */
  const [year, setYear] = useState<number | null>(null);
  const [view, setView] = useState<DomainSpareView | null>(null);
  /** Letošní rok z posledního ročního výhledu – výběr roku zůstane i během načítání. */
  const [currentYear, setCurrentYear] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let current = true;
    setFailed(false);
    const pending =
      mode === 'yearly' && year !== null ? loadRef.current(mode, year) : loadRef.current(mode);
    void pending.then((result) => {
      if (!current) return;
      if (result) {
        setView(result);
        if (result.currentYear !== undefined) setCurrentYear(result.currentYear);
      } else setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [mode, year]);

  // tabulka patří k režimu a roku, který je právě vybraný (při přepnutí se načítá nový výhled)
  const shown =
    view && view.mode === mode && (mode === 'stock' || year === null || view.year === year)
      ? view
      : null;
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
        {mode === 'yearly' && currentYear !== null && (
          <YearSelect current={currentYear} value={year ?? currentYear} onChange={setYear} />
        )}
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
      {shown && <DomainTable view={shown} slots={BUNDLE_SLOTS} />}
    </div>
  );
}

/** Výběr roku ročního přírůstku: letošek a `YEARS_BACK` let před ním (jen čísla roků). */
function YearSelect({
  current,
  value,
  onChange,
}: {
  current: number;
  value: number;
  onChange: (year: number | null) => void;
}): ReactElement {
  const years = Array.from({ length: YEARS_BACK + 1 }, (_, i) => current - i);
  return (
    <Tooltip content={<span className="whitespace-nowrap">Rok</span>}>
      <select
        data-testid="domain-year"
        aria-label="Rok"
        value={value}
        onChange={(e) => {
          const picked = Number(e.target.value);
          onChange(picked === current ? null : picked);
        }}
        className="ml-2 rounded-sm border border-[#5c4526] bg-[#15100b] px-1 py-0.5 text-sm tabular-nums"
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </Tooltip>
  );
}

/** Popisky řádků tabulky podle režimu: co číslo znamená (sídlo, doména) a předpona čtečky. */
function labelsOf(view: DomainSpareView): {
  village: (name: string) => string;
  total: string;
  totalHead: string;
  plus: string;
  minus: string;
} {
  if (view.mode === 'stock') {
    return {
      village: (name) => `Přebytek sídla ${name}`,
      total: 'Přebytek domény',
      totalHead: 'Doména po dávkách pánům',
      plus: 'přebytek',
      minus: 'schodek',
    };
  }
  const when = view.year === view.currentYear ? ' letos zatím' : ` v roce ${view.year ?? ''}`;
  return {
    village: (name) => `Přírůstek sídla ${name}${when}`,
    total: `Přírůstek domény${when}`,
    totalHead: 'Doména',
    plus: `přírůstek${when}`,
    minus: `úbytek${when}`,
  };
}

/** Tabulka přes celý rozevřený list: záhlaví ikon, řádky sídel a řádek součtu. */
function DomainTable({
  view,
  slots,
}: {
  view: DomainSpareView;
  slots: readonly BundleSlot[];
}): ReactElement {
  const labels = labelsOf(view);
  return (
    <table
      data-testid="domain-table"
      className="w-full table-fixed border-collapse text-sm tabular-nums"
    >
      <colgroup>
        <col style={{ width: '8rem' }} />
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
                prefix={labels.village(v.name)}
                tones={labels}
              />
            ))}
          </tr>
        ))}
        <tr data-testid="domain-total-row" className="border-t border-white/20">
          <th scope="row" className="pt-1 pr-1 text-left font-normal">
            <Tooltip block content={<span className="whitespace-nowrap">{labels.totalHead}</span>}>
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
              what={labels.totalHead.toLowerCase()}
              prefix={labels.total}
              tones={labels}
              total
            />
          ))}
        </tr>
      </tbody>
    </table>
  );
}

/**
 * Buňka jedné komodity: číslo zarovnané vpravo (schodek a úbytek červeně, nula ztlumená), nebo
 * pomlčka, když za vybraný rok nejsou záznamy.
 */
function Cell({
  slot,
  spare,
  what,
  prefix,
  tones,
  total = false,
}: {
  slot: BundleSlot;
  spare: MacroSpare | null;
  what: string;
  prefix: string;
  tones: { plus: string; minus: string };
  total?: boolean;
}): ReactElement {
  if (!spare) {
    return (
      <td className={`px-0.5 text-right ${total ? 'pt-1' : 'py-0.5'}`}>
        <Tooltip
          block
          content={
            <span className="whitespace-nowrap">
              {slot.label} – {NO_RECORDS}
            </span>
          }
        >
          <span
            tabIndex={0}
            aria-label={`${prefix}: ${slot.label.toLowerCase()} – ${NO_RECORDS}`}
            data-testid="domain-spare-item"
            data-slot={slot.key}
            data-empty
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
            {slot.label} – {value < 0 ? tones.minus : tones.plus} ({what})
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
