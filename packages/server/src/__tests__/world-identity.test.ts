// Identita světa při startu (docs/code/world.md – Identita světa): kdy se hlídá a co chyba říká.
import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '@bohemia/game';
import type { Database } from '@bohemia/db';
import {
  checkWorldIdentity,
  worldIdentityDifferences,
  worldIdentityFromEnv,
  worldIdentityMode,
} from '../world-identity';

const PROD = { NODE_ENV: 'production', WORLD_SEED: '123456' };

describe('identita světa', () => {
  it('hlídá jen ostrý běh: vývoj a build nic, e2e (vývojové nástroje) jen ohlásí', () => {
    expect(worldIdentityMode({})).toBe('off');
    expect(worldIdentityMode({ NODE_ENV: 'development' })).toBe('off');
    expect(worldIdentityMode({ ...PROD, NEXT_PHASE: 'phase-production-build' })).toBe('off');
    expect(worldIdentityMode({ ...PROD, BOHEMIA_DEV_TOOLS: '1' })).toBe('warn');
    expect(worldIdentityMode(PROD)).toBe('enforce');
  });

  it('z prostředí: bez WORLD_START/END ostrý svět, seed z WORLD_SEED', () => {
    expect(worldIdentityFromEnv(PROD)).toEqual({ ...OFFICIAL_WORLD, seed: 123456 });
    expect(
      worldIdentityFromEnv({
        ...PROD,
        WORLD_START: '2027-02-01T00:00:00+01:00',
        WORLD_END: '2028-02-01T00:00:00+01:00',
      }),
    ).toEqual({
      startMs: Date.parse('2027-01-31T23:00:00Z'),
      endMs: Date.parse('2028-01-31T23:00:00Z'),
      seed: 123456,
    });
    // ostrý běh bez seedu se nepustí vůbec (worldSeed)
    expect(() => worldIdentityFromEnv({ NODE_ENV: 'production' })).toThrow(/WORLD_SEED/);
  });

  it('nepřipravená databáze: ostrý běh skončí chybou, e2e jen varuje', async () => {
    const db = {
      insert: () => {
        throw new Error('databáze neexistuje');
      },
    } as unknown as Database;
    const warnings: string[] = [];
    const warn = (message: string): void => void warnings.push(message);
    await expect(checkWorldIdentity(db, PROD, warn)).rejects.toThrow('databáze neexistuje');
    expect(warnings).toEqual([]);
    await checkWorldIdentity(db, { ...PROD, BOHEMIA_DEV_TOOLS: '1' }, warn);
    expect(warnings).toHaveLength(1);
  });

  it('rozdíly vypíše česky po proměnných, seed bez hodnoty (je tajný)', () => {
    const stored = { startMs: 0, endMs: 1000, seed: 424242 };
    expect(worldIdentityDifferences(stored, { ...stored })).toEqual([]);
    const differences = worldIdentityDifferences(stored, { startMs: 0, endMs: 2000, seed: 777777 });
    expect(differences).toEqual([
      'WORLD_END: uložený 1970-01-01T00:00:01.000Z, v prostředí 1970-01-01T00:00:02.000Z',
      'WORLD_SEED: jiný než uložený',
    ]);
    expect(differences.join(' ')).not.toMatch(/424242|777777/);
  });
});
