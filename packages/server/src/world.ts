import {
  dayIndexOf,
  getWorldState,
  resolveWorldClock,
  type WorldClock,
  type WorldState,
} from '@bohemia/game';

/** Ostrý svět, nebo testovací svět z WORLD_START a WORLD_END. Volat při každém požadavku. */
export function currentWorld(): WorldClock {
  return resolveWorldClock({
    WORLD_START: process.env.WORLD_START,
    WORLD_END: process.env.WORLD_END,
  });
}

/** Dnešní herní den (index dne) světa; když svět neběží, jeho stav (text chyby skládá vstupní bod). */
export type WorldDay = { ok: true; day: number } | { ok: false; state: WorldState };

export function worldDayOf(nowMs: number, world: WorldClock): WorldDay {
  const state = getWorldState(nowMs, world);
  if (state.status !== 'running') return { ok: false, state };
  return { ok: true, day: dayIndexOf(state.date) };
}

/**
 * Výchozí seed světa pro vývoj a testy. Ostrý svět nastaví `WORLD_SEED` – po spuštění se nesmí
 * změnit (krajina každého políčka se z něj odvozuje a uložená sídla nesou svůj seed). Repo je
 * veřejné, takže s tímhle seedem si kdokoli spočítá celý svět – v produkci se nepoužije.
 */
export const DEFAULT_WORLD_SEED = 500_001;

/** Proměnné prostředí, ze kterých se čte svět, seed světa a vypínač vývojových nástrojů. */
export type WorldEnv = Partial<
  Record<
    'NODE_ENV' | 'NEXT_PHASE' | 'WORLD_START' | 'WORLD_END' | 'WORLD_SEED' | 'BOHEMIA_DEV_TOOLS',
    string
  >
>;

/** Běží ostrý proces (web `next start`, worker s NODE_ENV=production)? Build Next.js ne. */
export function isProductionRun(env: WorldEnv): boolean {
  return env.NODE_ENV === 'production' && env.NEXT_PHASE !== 'phase-production-build';
}

/**
 * Seed světa z `WORLD_SEED` (celé číslo 0 … 2^31 − 1); bez něj výchozí vývojový – jen ve vývoji,
 * v testech a při buildu. V produkci bez `WORLD_SEED` chyba: web ani worker nepoběží s veřejným
 * seedem (e2e proti produkčnímu buildu ho nastavují výslovně – playwright.config.ts).
 */
export function worldSeed(env: WorldEnv = process.env): number {
  const raw = env.WORLD_SEED?.trim();
  if (!raw) {
    if (isProductionRun(env)) {
      throw new Error(
        'WORLD_SEED není nastavený: ostrý svět (NODE_ENV=production) potřebuje vlastní tajný seed ' +
          '(celé číslo 0 … 2147483647), stejný pro web i worker.',
      );
    }
    return DEFAULT_WORLD_SEED;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value >= 2 ** 31) {
    throw new Error('WORLD_SEED: čekám celé číslo 0 … 2147483647.');
  }
  return value;
}

/**
 * Smí běžet vývojové nástroje (skok v čase, mapa světa, vynucené pohromy, vývojové účty)? V produkci
 * ne – bez ohledu na příznak účtu `devMode`; výjimka jen výslovně `BOHEMIA_DEV_TOOLS=1` (e2e
 * běží proti produkčnímu buildu – playwright.config.ts). Ve vývoji a testech ano.
 */
export function devToolsEnabled(env: WorldEnv = process.env): boolean {
  return env.NODE_ENV !== 'production' || env.BOHEMIA_DEV_TOOLS === '1';
}
