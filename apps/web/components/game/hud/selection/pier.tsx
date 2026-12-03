'use client';

import type { ReactElement } from 'react';
import type { SelectionDetails } from '@/lib/selection-details';
import { Bar } from './parts';

/**
 * Molo (boats.md – Molo): staveniště s průběhem stavby; hotové molo nemá co ukázat (čluny u něj
 * přibudou v dalších úlohách plánu) – jen ikony a čísla.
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
    </div>
  );
}
