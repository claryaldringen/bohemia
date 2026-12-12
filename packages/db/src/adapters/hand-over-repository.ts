import { and, eq, inArray, isNull } from 'drizzle-orm';
import { npcAccountId, type HandOverResult, type HouseHandOverRepository } from '@bohemia/game';
import type { Database } from '../client';
import { dialog, house, journey, settlement, stewardship, user } from '../schema';

/**
 * Drizzle adaptér portu HouseHandOverRepository (population.md – Rod převezme NPC). Jedna
 * transakce jen přepisuje řádky – žádné herní rozhodování. Řádek rodu se zamkne napřed
 * (`FOR UPDATE`): souběžné předání počká a po commitu prvního už rod hráči nepatří → null.
 */
export function createHandOverRepository(db: Database): HouseHandOverRepository {
  return {
    async handOverToNpc({ houseId, fromPlayerId, now }): Promise<HandOverResult | null> {
      return db.transaction(async (tx) => {
        const [own] = await tx
          .select({ id: house.id })
          .from(house)
          .where(
            and(
              eq(house.id, houseId),
              eq(house.playerId, fromPlayerId),
              eq(house.kind, 'player'),
              isNull(house.endedAt),
            ),
          )
          .for('update');
        if (!own) return null;
        const npcPlayerId = npcAccountId(houseId);
        // NPC účet: uživatel bez přihlašovacího účtu (`account`), doména `.invalid` nikomu nepatří
        await tx
          .insert(user)
          .values({
            id: npcPlayerId,
            name: 'NPC',
            email: `${npcPlayerId}@npc.invalid`,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing();
        await tx
          .update(house)
          .set({ playerId: npcPlayerId, kind: 'npc' })
          .where(eq(house.id, houseId));
        // sídla hráče (i sídelní – hráč dostane nové v `enterGame`); předávané jinému čeká dál
        const owned = await tx
          .update(settlement)
          .set({ ownerId: npcPlayerId })
          .where(and(eq(settlement.ownerId, fromPlayerId), isNull(settlement.archivedAt)))
          .returning({ id: settlement.id });
        // sídla čekající na hráče převezme NPC účet (`acceptHolderTransfers` ve workeru)
        const pending = await tx
          .update(settlement)
          .set({ pendingOwnerId: npcPlayerId })
          .where(and(eq(settlement.pendingOwnerId, fromPlayerId), isNull(settlement.archivedAt)))
          .returning({ id: settlement.id });
        const journeys = await tx
          .update(journey)
          .set({ playerId: npcPlayerId })
          .where(and(eq(journey.playerId, fromPlayerId), eq(journey.status, 'active')))
          .returning({ id: journey.id });
        const dialogs = await tx
          .update(dialog)
          .set({ playerId: npcPlayerId })
          .where(
            and(eq(dialog.playerId, fromPlayerId), inArray(dialog.status, ['open', 'carried'])),
          )
          .returning({ id: dialog.id });
        const stewardships = await tx
          .update(stewardship)
          .set({ kind: 'npc' })
          .where(
            and(
              eq(stewardship.stewardHouseId, houseId),
              eq(stewardship.kind, 'player'),
              isNull(stewardship.endedAt),
            ),
          )
          .returning({ id: stewardship.id });
        return {
          npcPlayerId,
          settlements: owned.length + pending.length,
          journeys: journeys.length,
          dialogs: dialogs.length,
          stewardships: stewardships.length,
        };
      });
    },
  };
}
