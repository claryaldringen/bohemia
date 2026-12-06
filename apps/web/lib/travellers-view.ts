import type { CaravanOnCell, GridCell, TravellerOnCell } from '@bohemia/game';

// Kdo právě jde mapou vsi – odpověď `GET /api/travellers?village=` (docs/code/web-ui.md – Route
// handlery; docs/code/scene-village.md – Karavany kupců ve scéně). Typy sdílí route i klient.

/** Odpověď route: kdo jde mapou vsi, nebo chyba (nepřihlášený). */
export type TravellersResponse = { travellers: TravellerOnCell[] } | { error: string };

const cellKey = (c: GridCell | null): string => (c === null ? '-' : `${c.x},${c.y}`);

/** Klíč seznamu – nový seznam jen při změně poutníků, jejich směru, času nebo čekání. */
export function travellersKey(list: readonly TravellerOnCell[]): string {
  return list
    .map(
      (t) =>
        `${t.key}:${cellKey(t.prev)}>${cellKey(t.next)}:${t.enterMs}-${t.exitMs}:${t.waiting ? 'w' : ''}`,
    )
    .join('|');
}

/**
 * Karavany kupců ze seznamu pro scénu (`LandscapeScene.setMerchantCaravans`) – ostatní druhy
 * (výpravy, zásilky, lidé) kreslí scéna až s cestami mezi vsemi (plán 2026-12-05-travel-tempo –
 * Úloha 10).
 */
export function sceneCaravansOf(list: readonly TravellerOnCell[]): CaravanOnCell[] {
  const out: CaravanOnCell[] = [];
  for (const t of list) {
    if (t.kind !== 'caravan' || t.prev === null || t.next === null) continue;
    out.push({
      key: t.key,
      prev: t.prev,
      next: t.next,
      enterMs: t.enterMs,
      exitMs: t.exitMs,
      waiting: t.waiting,
      ...(t.stayMs !== undefined ? { stayMs: t.stayMs } : {}),
    });
  }
  return out;
}
