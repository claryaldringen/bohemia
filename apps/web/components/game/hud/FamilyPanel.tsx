'use client';

import type { ReactElement } from 'react';
import type { FamilyView } from '@/lib/family-view';
import type { HouseView } from '@/lib/house-view';
import { DomainFoodRows } from './DomainFood';
import { Tooltip } from './Tooltip';
import { FamilyTree } from './house/FamilyTree';
import { HouseLink, Icon, Portrait, Row } from './house/parts';

// Záložka Rod (family-tree.md – Záložky knihy, Rod – rodokmen): rodokmen, jehož osou je kmen,
// pečeť s počtem nástupnictví bez losu a Jídlo domény. Řádky vazalství (páni, vazalové, jednání,
// spory, hráči, pozvánky) jsou v záložce Vazalové (`VassalsPanel`). Jako v 0 A.D. jen portréty,
// ikony a čísla, slova v popiscích.

/**
 * Záložka Rod – obsah záložky knihy (web-ui.md – Kniha; okno, Esc a zavření dává kniha). `view` je
 * null, dokud se načítá rod, `family` dokud se načítá rodokmen (`familyTree` – jen při otevření
 * záložky); `error` je důvod selhání česky.
 */
export function FamilyPanel({
  view,
  family,
  error,
}: {
  view: HouseView | null;
  family: FamilyView | null;
  error: string | null;
}): ReactElement {
  return (
    <div data-testid="family-panel">
      {error && (
        <span data-testid="family-error" className="block pb-1 text-xs text-red-400">
          {error}
        </span>
      )}
      {!view ? (
        <div className="py-4 text-center text-sm opacity-70" aria-busy>
          …
        </div>
      ) : (
        <>
          <Row
            label="Rod"
            testId="house-own"
            align="start"
            marker={<Portrait icon="people" size={22} />}
          >
            <div className="flex w-full items-start gap-2">
              <FamilyTree view={family} />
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
            </div>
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
