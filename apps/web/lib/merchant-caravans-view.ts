import type { CaravanOnCell } from '@bohemia/game';

// Karavany kupců na mapě vsi – odpověď `GET /api/caravans?village=` (docs/code/web-ui.md – Route
// handlery; docs/code/scene-village.md – Karavany kupců ve scéně). Typy sdílí route i klient.

/** Odpověď route: karavany na mapě vsi, nebo chyba (nepřihlášený). */
export type MerchantCaravansResponse = { caravans: CaravanOnCell[] } | { error: string };

/** Klíč seznamu – nový seznam jen při změně karavan, jejich směru nebo času. */
export function merchantCaravansKey(list: readonly CaravanOnCell[]): string {
  return list
    .map(
      (c) =>
        `${c.key}:${c.prev.x},${c.prev.y}>${c.next.x},${c.next.y}:${c.enterMs}-${c.exitMs}:${c.waiting ? 'w' : ''}`,
    )
    .join('|');
}
