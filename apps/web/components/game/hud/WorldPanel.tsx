'use client';

import type { ReactElement } from 'react';
import type { WorldTextSection } from '@/lib/world-description-text';

/**
 * Záložka Svět knihy (world-description.md – Rozhodnutí 3, web-ui.md – Kniha): slovní popis okolí
 * vsi po směrech světa a po řece – co rod ví od kupců, z výprav a od sousedů. Popis světa je text
 * (výjimka z „jako v 0 A.D.“, kterou chtěl Martin 4. 12. 2026); text jde označit. Okno dává kniha.
 */
export function WorldPanel({
  sections,
  error,
}: {
  /** Úseky popisu; null – popis se teprve načítá. */
  sections: WorldTextSection[] | null;
  error: string | null;
}): ReactElement {
  return (
    <div data-testid="world-panel">
      {error && (
        <p data-testid="world-error" className="pb-2 text-sm text-red-400">
          {error}
        </p>
      )}
      {sections === null ? (
        !error && (
          <div className="py-2 text-center text-sm opacity-70" aria-busy>
            …
          </div>
        )
      ) : (
        <div className="flex flex-col gap-2.5 pr-1 select-text" data-testid="world-sections">
          {sections.map((section) => (
            <section key={section.heading} data-testid="world-section">
              <p className="text-sm leading-snug">
                <strong
                  data-testid="world-heading"
                  className="font-serif font-semibold text-[#f3cf86]"
                >
                  {section.heading}
                </strong>{' '}
                <span data-testid="world-text">{section.text}</span>
              </p>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
