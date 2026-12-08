import { and, eq, not, sql } from 'drizzle-orm';
import type { CampaignConversions, ConversionSave } from '@bohemia/game';
import type { Database } from '../client';
import { campaign, campaignCheckpoint, journey, journeyCheckpoint } from '../schema';

/**
 * Drizzle adaptér portu CampaignConversions (plán 2026-12-06-groups – Úloha B10): v jedné transakci
 * pod zámkem bodu tažení (`FOR UPDATE` jako `saveCheckpoint`) ověří, že bod stojí na `fromTick`, nemá
 * schránku a tažení běží, a že hráč nemá běžící výpravu (`taken` – jedna na hráče, Úloha B9; starší
 * výprava za ves `per_village` nevadí – jinak by narazil
 * částečný unikátní index); pak založí výpravu s bodem a schránkou a tažení ukončí (`done`, bod
 * `phase: 'done'`) – bez událostí.
 */
export function createCampaignConversions(db: Database): CampaignConversions {
  return {
    convert(campaignId, input): Promise<ConversionSave> {
      return db.transaction(async (tx) => {
        const [point] = await tx
          .select({ tick: campaignCheckpoint.tick, outbox: campaignCheckpoint.outbox })
          .from(campaignCheckpoint)
          .where(eq(campaignCheckpoint.campaignId, campaignId))
          .for('update');
        if (!point || point.tick !== input.fromTick || point.outbox !== null) return 'stale';
        const [row] = await tx
          .select({ status: campaign.status })
          .from(campaign)
          .where(eq(campaign.id, campaignId));
        if (row?.status !== 'active') return 'stale';
        const state = input.journey;
        const [taken] = await tx
          .select({ id: journey.id })
          .from(journey)
          .where(
            and(
              eq(journey.playerId, state.playerId),
              eq(journey.status, 'active'),
              not(journey.perVillage),
            ),
          );
        if (taken) return 'taken';
        await tx.insert(journey).values({
          id: state.id,
          playerId: state.playerId,
          homeVillageId: state.home.villageId,
          status: 'active',
          createdAt: input.createdAt,
        });
        await tx
          .insert(journeyCheckpoint)
          .values({ journeyId: state.id, tick: state.tick, state, outbox: input.outbox });
        await tx
          .update(campaignCheckpoint)
          .set({
            state: sql`jsonb_set(${campaignCheckpoint.state}, '{phase}', '"done"')`,
            updatedAt: sql`now()`,
          })
          .where(eq(campaignCheckpoint.campaignId, campaignId));
        await tx.update(campaign).set({ status: 'done' }).where(eq(campaign.id, campaignId));
        return 'converted';
      });
    },
  };
}
