'use client';

import type { ReactElement } from 'react';
import type { SelectionDetails } from '@/lib/selection-details';
import { Bar, Stat } from './parts';

/**
 * Molo (boats.md – Molo): staveniště s průběhem stavby; hotové molo ukáže, kolik člunů u něj kotví –
 * jen ikona a číslo.
 */
export function PierBody({
  details,
}: {
  details: Extract<SelectionDetails, { kind: 'pier' }>;
}): ReactElement {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1.5">
      {!details.built && (
        <Bar value={details.progress} name="Stavba" testId="selection-pier-progress" />
      )}
      {details.built && details.moored > 0 && (
        <Stat
          icon="monoxyl"
          name="Monoxyl – náklad 400 kg, pluje jeden člověk (kotví u mola)"
          testId="selection-pier-boats"
        >
          {details.moored}
        </Stat>
      )}
    </div>
  );
}
