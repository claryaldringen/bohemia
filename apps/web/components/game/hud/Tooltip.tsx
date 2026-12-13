'use client';

import { useRef, type CSSProperties, type ReactElement, type ReactNode } from 'react';

/** Odsazení bubliny od kotvy (px). */
const GAP = 6;

/**
 * Poloha bubliny vůči kotvě. Bublina je `position: fixed`, takže ji neořízne `overflow: hidden`
 * žádného předka (okraj knihy, panel); souřadnice vyjdou z obdélníku kotvy a posun o vlastní
 * rozměr obstará `transform`, takže bublinu není třeba předem měřit.
 */
export function tooltipStyle(placement: Placement, rect: DOMRect): CSSProperties {
  const midX = rect.left + rect.width / 2;
  const midY = rect.top + rect.height / 2;
  switch (placement) {
    case 'below':
      return { left: midX, top: rect.bottom + GAP, transform: 'translateX(-50%)' };
    case 'above':
      return { left: midX, top: rect.top - GAP, transform: 'translate(-50%, -100%)' };
    case 'above-left':
      return { left: rect.right, top: rect.top - GAP, transform: 'translate(-100%, -100%)' };
    case 'below-left':
      return { left: rect.right, top: rect.bottom + GAP, transform: 'translateX(-100%)' };
    case 'below-right':
      return { left: rect.left, top: rect.bottom + GAP };
    case 'left':
      return { left: rect.left - GAP - 2, top: midY, transform: 'translate(-100%, -50%)' };
  }
}

type Placement = 'below' | 'above' | 'above-left' | 'below-left' | 'below-right' | 'left';

/**
 * Popisek při najetí myší nebo fokusu (jako v 0 A.D.) – krátký název, u staveb i cena.
 * Obsah je jen vizuální doplněk: tlačítka nesou název v `aria-label`. Delší věta (důvod, proč
 * stavba nejde) se zalomí i v panelu, který zalamování vypíná (`whitespace-normal`). Ukáže ho jen
 * vlastní obal (`tooltip-host`) a jen když je to nejvnitřnější obal pod myší (`:hover`) nebo
 * s fokusem (`:focus-within`) – bez dalšího takového obalu uvnitř (`:has()`, pravidla v
 * `globals.css`), takže ikona uvnitř obalu zprávy o vsi v panelu Trh ukáže jen svůj popisek.
 */
export function Tooltip({
  content,
  placement = 'below',
  block = false,
  off = false,
  denied = null,
  children,
}: {
  content: ReactNode;
  placement?: Placement;
  /** Obal přes celou šířku (tlačítko nabídky), jinak jen kolem obsahu. */
  block?: boolean;
  /** Popisek se neukáže – např. tlačítko s otevřenou nabídkou by jím nabídku zakrylo. */
  off?: boolean;
  /** Důvod, proč ovládací prvek nejde (chybí právo – seniorate.md); místo obsahu se ukáže červeně. */
  denied?: string | null;
  children: ReactNode;
}): ReactElement {
  const host = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  // při najetí nebo fokusu se bublina přišpendlí k aktuální poloze kotvy
  const place = (): void => {
    if (!host.current || !tip.current) return;
    const style = tooltipStyle(placement, host.current.getBoundingClientRect());
    tip.current.style.left = `${style.left}px`;
    tip.current.style.top = `${style.top}px`;
    tip.current.style.transform = style.transform ?? '';
  };
  return (
    <span
      ref={host}
      onMouseEnter={place}
      onFocus={place}
      className={`tooltip-host relative ${block ? 'flex' : 'inline-flex'}`}
    >
      {children}
      {!off && (
        <span
          ref={tip}
          role="tooltip"
          className="hud-tooltip pointer-events-none fixed z-[60] hidden w-max max-w-64 px-2 whitespace-normal py-1 text-xs leading-snug"
        >
          {denied === null ? (
            content
          ) : (
            <span data-testid="rights-reason" className="font-semibold text-red-400">
              {denied}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
