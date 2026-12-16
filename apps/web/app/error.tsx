'use client';

import Link from 'next/link';
import type { ReactElement } from 'react';
import { AuthCard } from '@/components/auth/AuthCard';

/**
 * Chyba stránky (Next.js – error boundary segmentu): hráč neuvidí technický výpis, jen krátkou
 * zprávu a cestu zpět. Podrobnosti jsou v logu serveru (`digest`).
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }): ReactElement {
  return (
    <AuthCard
      title="Něco se pokazilo"
      footer={
        <p>
          <Link href="/" className="underline">
            Zpět na úvod
          </Link>
        </p>
      }
    >
      <p className="mb-5">Posel cestou zabloudil. Zkus to znovu.</p>
      <button
        type="button"
        onClick={() => retry()}
        className="w-full rounded-md bg-stone-800 px-4 py-2 text-stone-50 hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300"
      >
        Zkusit znovu
      </button>
    </AuthCard>
  );
}
