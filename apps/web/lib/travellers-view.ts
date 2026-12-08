import type { GridCell, TravellerOnCell } from '@bohemia/game';

// Kdo právě jde mapou vsi – odpověď `GET /api/travellers?village=` (docs/code/web-ui.md – Route
// handlery; docs/code/scene-village.md – Karavany kupců ve scéně, Cesty mezi vsemi ve scéně). Typy
// sdílí route i klient; scéna je kreslí celé (scene/travellers.ts).

/** Odpověď route: kdo jde mapou vsi, nebo chyba (nepřihlášený). */
export type TravellersResponse = { travellers: TravellerOnCell[] } | { error: string };

const cellKey = (c: GridCell | null): string => (c === null ? '-' : `${c.x},${c.y}`);

/** Klíč seznamu – nový seznam jen při změně poutníků, jejich směru, času, čekání nebo boje. */
export function travellersKey(list: readonly TravellerOnCell[]): string {
  return list
    .map(
      (t) =>
        `${t.key}:${cellKey(t.prev)}>${cellKey(t.next)}:${t.enterMs}-${t.exitMs}:${t.waiting ? 'w' : ''}${t.heldMs !== undefined ? `h${t.heldMs}` : ''}`,
    )
    .join('|');
}
