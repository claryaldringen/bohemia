'use client';

import type { ReactElement } from 'react';
import type { SelectionDetails } from '@/lib/selection-details';
import { DemolitionBar } from '../StructureUseButtons';
import { Bar, RepairBar, Stat, Wear } from './parts';

/** Ikona mostu v `public/icons/build/` – dřevěný, kamenný. */
export const BRIDGE_ICONS = { wood: 'most', stone: 'most-kamenny' } as const;
/** Název mostu v panelu – dřevěný, kamenný. */
export const BRIDGE_NAMES = { wood: 'Dřevěný most', stone: 'Kamenný most' } as const;

/**
 * Most (bridges.md): staveniště s průběhem stavby; hotový ukáže délku, stav dřeva dřevěného mostu
 * a průběh opravy – jen ikony a čísla, slova v popiscích (Zapálit je mezi tlačítky panelu).
 */
export function BridgeBody({
  details,
}: {
  details: Extract<SelectionDetails, { kind: 'bridge' }>;
}): ReactElement {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1.5">
      {!details.built && details.use?.demolishing == null && (
        <Bar value={details.progress} name="Stavba" testId="selection-bridge-progress" />
      )}
      <DemolitionBar use={details.use} />
      {details.built && (
        <div className="flex items-center gap-2">
          <Stat
            src={`/icons/build/${BRIDGE_ICONS[details.bridgeKind]}.png`}
            name="Délka mostu"
            testId="selection-bridge-length"
          >
            {details.lengthM} m
          </Stat>
          {details.bridgeKind === 'wood' && (
            <Wear condition={details.condition ?? 1} abandoned={false} name="Stav dřeva" />
          )}
        </div>
      )}
      {details.repair !== undefined && <RepairBar value={details.repair} />}
    </div>
  );
}
