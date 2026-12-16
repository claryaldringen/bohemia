'use client';

import type { ReactElement } from 'react';
import './globals.css';

/**
 * Chyba kořenového rozvržení (Next.js – nahradí celé `layout.tsx`, proto vlastní `<html>`):
 * krátká zpráva v duchu hry a nové načtení.
 */
export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}): ReactElement {
  return (
    <html lang="cs">
      <body className="bg-stone-100 text-stone-900 antialiased dark:bg-stone-950 dark:text-stone-100">
        <main className="flex min-h-screen items-center justify-center px-4 py-12">
          <section className="w-full max-w-sm rounded-lg border border-stone-300 bg-white/60 p-6 text-center shadow-sm dark:border-stone-800 dark:bg-stone-900/60">
            <h1 className="mb-5 font-serif text-2xl">Něco se pokazilo</h1>
            <p className="mb-5">Posel cestou zabloudil. Zkus to znovu.</p>
            <button
              type="button"
              onClick={() => retry()}
              className="w-full rounded-md bg-stone-800 px-4 py-2 text-stone-50 hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300"
            >
              Zkusit znovu
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
