import { claimWorldIdentity, type Database, type WorldIdentity } from '@bohemia/db';
import { resolveWorldClock } from '@bohemia/game';
import { devToolsEnabled, isProductionRun, worldSeed, type WorldEnv } from './world';

/**
 * Jak start hlídá identitu světa (docs/code/world.md – Identita světa): mimo produkci nic (`off`);
 * produkční build s vývojovými nástroji (e2e – vlastní testovací svět a opakovaně používaná
 * databáze) identitu zapíše, ale rozdíl jen ohlásí (`warn`); ostrý svět při rozdílu odmítne běžet.
 */
export type WorldIdentityMode = 'off' | 'warn' | 'enforce';

export function worldIdentityMode(env: WorldEnv): WorldIdentityMode {
  if (!isProductionRun(env)) return 'off';
  return devToolsEnabled(env) ? 'warn' : 'enforce';
}

/** Identita světa z prostředí procesu – stejné čtení jako `currentWorld` a `worldSeed`. */
export function worldIdentityFromEnv(env: WorldEnv): WorldIdentity {
  const clock = resolveWorldClock({ WORLD_START: env.WORLD_START, WORLD_END: env.WORLD_END });
  return { startMs: clock.startMs, endMs: clock.endMs, seed: worldSeed(env) };
}

/**
 * Rozdíly uložené identity a prostředí česky; prázdné – shodné. Seed se nevypisuje (je tajný –
 * z něj se spočítá celá mapa světa).
 */
export function worldIdentityDifferences(stored: WorldIdentity, env: WorldIdentity): string[] {
  const at = (ms: number): string => new Date(ms).toISOString();
  const differences: string[] = [];
  if (stored.startMs !== env.startMs) {
    differences.push(`WORLD_START: uložený ${at(stored.startMs)}, v prostředí ${at(env.startMs)}`);
  }
  if (stored.endMs !== env.endMs) {
    differences.push(`WORLD_END: uložený ${at(stored.endMs)}, v prostředí ${at(env.endMs)}`);
  }
  if (stored.seed !== env.seed) differences.push('WORLD_SEED: jiný než uložený');
  return differences;
}

/**
 * Při startu webu nebo workeru: v produkci zapíše identitu světa z prostředí, když v databázi ještě
 * není (první start), a porovná ji s uloženou. Ostrý svět při rozdílu vyhodí chybu – proces nesmí
 * běžet (jiný dnešek nebo jiná kostra světa než u uložených sídel); e2e rozdíl i nepřipravenou
 * databázi jen ohlásí `warn`.
 */
export async function checkWorldIdentity(
  db: Database,
  env: WorldEnv,
  warn: (message: string) => void,
): Promise<void> {
  const mode = worldIdentityMode(env);
  if (mode === 'off') return;
  const expected = worldIdentityFromEnv(env);
  let stored: WorldIdentity;
  try {
    stored = await claimWorldIdentity(db, expected);
  } catch (error) {
    // e2e: Playwright pustí server dřív, než `globalSetup` databázi založí a zmigruje
    if (mode === 'enforce') throw error;
    warn('Identita světa se neověřila – databáze ještě není připravená.');
    return;
  }
  const differences = worldIdentityDifferences(stored, expected);
  if (differences.length === 0) return;
  const message =
    `Identita světa v databázi se liší od prostředí procesu – ${differences.join('; ')}. ` +
    'Svět se po prvním startu nesmí změnit: oprav WORLD_START, WORLD_END a WORLD_SEED tohoto ' +
    'procesu (web i worker musí mít stejné jako při prvním startu).';
  if (mode === 'enforce') throw new Error(message);
  warn(message);
}
