'use client';

import { useEffect, useState, type ReactElement } from 'react';
import type { DomainVillageSpare, MacroSpare } from '@bohemia/game';
import { BUNDLE_SLOTS, bundleValue, formatAmount } from '@/lib/terms-view';
import { TermIconImg } from './TermsForm';
import { Tooltip } from './Tooltip';

// Záložka Doména (Martin 13. 12. 2026: „A takovou tu hospodářskou statistiku vyhoď z vazalů
// a udělej na ni samostatnou stránku doména. Zobrazuj tam pouze přebytek, ale za to u všech
// komodit.“): přebytek vlastních vsí rodu po odečtení dávek pánům – jedna ikona na každou komoditu
// (obilí, seno, dobytek, koně, klády, kámen, víno, mince, zlato, hřivny, lidé, robota). Jako
// v 0 A.D. ikony s čísly, slova jen v popiscích. Výhled se načte při otevření záložky.

/** Výhled domény: součet po dávkách pánům a řádky sídel (hrubé, před dávkami). */
export interface DomainSpareView {
  spare: MacroSpare;
  villages: DomainVillageSpare[];
}

const FAILED = 'Přebytek domény se nepodařilo načíst.';

/** Záložka Doména – obsah záložky knihy; `load` vrátí výhled, nebo null (selhání). */
export function DomainPanel({
  load,
}: {
  load: () => Promise<DomainSpareView | null>;
}): ReactElement {
  const [spare, setSpare] = useState<DomainSpareView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    void load().then((result) => {
      if (!current) return;
      if (result) setSpare(result);
      else setFailed(true);
    });
    return () => {
      current = false;
    };
    // výhled se načítá jen při otevření záložky (panel se připojí s ní)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div data-testid="domain-panel">
      {failed && (
        <span data-testid="domain-error" className="block pb-1 text-xs text-red-400">
          {FAILED}
        </span>
      )}
      {!spare && !failed && (
        <div className="py-4 text-center text-sm opacity-70" aria-busy>
          …
        </div>
      )}
      {spare && (
        <div className="flex flex-col gap-2 py-2">
          {spare.villages.map((v) => (
            <div
              key={v.villageId}
              data-testid="domain-village-row"
              data-village={v.villageId}
              className="flex flex-wrap items-center gap-x-4 gap-y-1"
            >
              <Tooltip content={<span className="whitespace-nowrap">{v.name}</span>}>
                <span tabIndex={0} aria-label={v.name} className="inline-flex items-center gap-1">
                  <TermIconImg icon={{ set: 'resources', name: 'manor' }} size={24} />
                  <span className="text-sm">{v.name}</span>
                </span>
              </Tooltip>
              <SpareItems
                spare={v.spare}
                what="přebytek sídla"
                prefix={`Přebytek sídla ${v.name}`}
              />
            </div>
          ))}
          <div
            data-testid="domain-total-row"
            className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/20 pt-2"
          >
            <SpareItems
              spare={spare.spare}
              what="přebytek domény po dávkách pánům"
              prefix="Přebytek domény"
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** Ikony s čísly – jedna na každou komoditu (nula ztlumená). */
function SpareItems({
  spare,
  what,
  prefix,
}: {
  spare: MacroSpare;
  what: string;
  prefix: string;
}): ReactElement {
  return (
    <>
      {BUNDLE_SLOTS.map((slot) => {
        const value = Math.max(0, bundleValue(spare, slot.key));
        const amount = `${formatAmount(value)}${slot.unit ? ` ${slot.unit}` : ''}`;
        return (
          <Tooltip
            key={slot.key}
            content={
              <span className="whitespace-nowrap">
                {slot.label} – {what}
              </span>
            }
          >
            <span
              tabIndex={0}
              aria-label={`${prefix}: ${slot.label.toLowerCase()} ${amount}`}
              data-testid="domain-spare-item"
              data-slot={slot.key}
              className={`inline-flex items-center gap-1 text-sm tabular-nums ${value === 0 ? 'opacity-50' : ''}`}
            >
              <TermIconImg icon={slot.icon} size={28} />
              {formatAmount(value)}
            </span>
          </Tooltip>
        );
      })}
    </>
  );
}
