import { devToolsEnabled } from '@bohemia/server';

/**
 * Vývojový režim přihlášeného účtu – příznak `devMode` (nastavit ho smí jen seed skripty) a zároveň
 * zapnuté vývojové nástroje (`devToolsEnabled`: v produkci vypnuté bez ohledu na příznak, výjimka
 * `BOHEMIA_DEV_TOOLS=1` pro e2e). Jediné místo, odkud dev akce, stránky a route berou `devMode`.
 */
export function sessionDevMode(user: { devMode?: boolean | null }): boolean {
  return user.devMode === true && devToolsEnabled();
}
