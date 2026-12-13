import type { ReactElement } from 'react';
import type { CaptureRef } from '@bohemia/game';
import { Portrait, ROW, SetFireButton, Stat, type ForeignBuilding } from './parts';

/**
 * Panel vybrané cizí budovy (plán Dobývání budov – Úloha 11; building-capture.md – Rozhraní): obydlí
 * nebo kostel vsi ve válce, kterou má výprava k dispozici. O cizí budově hráč zná jen to, že stojí,
 * a kolik jeho lidí je uvnitř (`inside`) – proto nemá údaje jako vlastní obydlí. Zapálit
 * (`SetFireButton`) je tu jen u budovy k dispozici (`foreign.atHand`); Vyjít mají lidé uvnitř
 * v panelu vlastní výpravy.
 */
export function ForeignBuildingPanel({
  foreign,
  building,
  inside,
}: {
  foreign: ForeignBuilding;
  building: CaptureRef;
  /** Kolik lidí výprav hráče je uvnitř. */
  inside: number;
}): ReactElement {
  return (
    <section
      data-testid="selection-panel"
      data-kind="foreign-building"
      data-hud-block
      aria-label="Výběr"
      className="hud-panel hud-selection fixed left-1/2 z-20 w-max min-w-[20rem] -translate-x-1/2 p-2 whitespace-nowrap"
    >
      <div className="flex min-h-24 gap-3">
        <Portrait
          icon={building.kind === 'church' ? 'kostel-rotunda' : 'manor'}
          name={building.kind === 'church' ? 'Kostel' : 'Cizí obydlí'}
          {...(building.kind === 'church' ? {} : { dir: 'resources' as const })}
        />
        <div className="hud-split">
          <div className="flex min-w-0 flex-col justify-center gap-1.5">
            <div className={ROW}>
              {inside > 0 && (
                <Stat
                  src="/icons/war/alarm-people.png"
                  name={building.kind === 'church' ? 'Lidé v kostele' : 'Lidé v domě'}
                  testId="selection-foreign-inside"
                >
                  {inside}
                </Stat>
              )}
            </div>
          </div>
          {foreign.atHand && (
            <div className="hud-commands flex items-center gap-1">
              <SetFireButton foreign={foreign} building={building} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
