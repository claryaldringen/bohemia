'use client';

import type { ReactElement } from 'react';
import type { HouseView } from '@/lib/house-view';
import { DomainFoodRows } from './DomainFood';
import { Tooltip } from './Tooltip';
import { HouseLink, Icon, Man, Portrait, Row } from './house/parts';

// Záložka Rod (family-tree.md – Záložky knihy): muži rodu – místo, kam přijde rodokmen –, pečeť
// s počtem nástupnictví bez losu a Jídlo domény. Řádky vazalství (páni, vazalové, jednání, spory,
// hráči, pozvánky) jsou v záložce Vazalové (`VassalsPanel`). Jako v 0 A.D. jen ikony s čísly,
// slova v popiscích.

/**
 * Záložka Rod – obsah záložky knihy (web-ui.md – Kniha; okno, Esc a zavření dává kniha). `view` je
 * null, dokud se načítá.
 */
export function FamilyPanel({
  view,
  onSelectVillage,
}: {
  view: HouseView | null;
  /** Klik na portrét muže rodu přepne pohled na jeho ves. */
  onSelectVillage?: (villageId: string) => void;
}): ReactElement {
  return (
    <div data-testid="family-panel">
      {!view ? (
        <div className="py-4 text-center text-sm opacity-70" aria-busy>
          …
        </div>
      ) : (
        <>
          <Row label="Rod" testId="house-own" marker={<Portrait icon="people" size={22} />}>
            {view.own.map((m, i) => (
              <Man key={i} man={m} onSelect={(id) => onSelectVillage?.(id)} />
            ))}
            {view.successionCredits > 0 && (
              <Tooltip content="Nástupnictví bez losu">
                <span
                  tabIndex={0}
                  aria-label="Nástupnictví bez losu"
                  data-testid="house-succession-credits"
                  className="ml-auto inline-flex items-center gap-0.5"
                >
                  <Icon name="seal" size={24} />
                  <span className="text-sm font-semibold tabular-nums">
                    {view.successionCredits}
                  </span>
                </span>
              </Tooltip>
            )}
          </Row>
          {view.domainFood && (
            <Row label="Jídlo domény" testId="house-food" marker={<Icon name="grain" />}>
              <DomainFoodRows
                food={view.domainFood}
                renderHouse={(h, testId) => <HouseLink house={h} testId={testId} />}
              />
            </Row>
          )}
        </>
      )}
    </div>
  );
}
