import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { StewardGuardVillages } from '@bohemia/game';
import type { Database } from '../client';
import { settlement, village } from '../schema';

/**
 * Drizzle adaptér portu StewardGuardVillages (plán 2026-12-05-patrols – Úloha 7): vsi aktivních
 * sídel, jejichž souhrn nese `stewardGuards` (správce chce hlídky, nebo je odvolává) – jeden dotaz
 * bez načtení stavu, podle id vsi. Úloha světa (`stepStewardGuards`) si stav ověří sama.
 */
export function createStewardGuardVillages(db: Database): StewardGuardVillages {
  return {
    async list(): Promise<string[]> {
      const rows = await db
        .select({ id: village.id })
        .from(village)
        .innerJoin(settlement, eq(settlement.id, village.settlementId))
        .where(
          and(isNull(settlement.archivedAt), sql`(${village.digest}->>'stewardGuards') = 'true'`),
        )
        .orderBy(asc(village.id));
      return rows.map((r) => r.id);
    },
  };
}
