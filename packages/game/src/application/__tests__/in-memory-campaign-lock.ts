import type { CampaignLock } from '../campaigns';

/** Zámek tažení v paměti; `held` = tažení, která právě počítá „jiný proces“. */
export class InMemoryCampaignLock implements CampaignLock {
  readonly held = new Set<string>();

  async tryRun<T>(
    campaignId: string,
    run: () => Promise<T>,
  ): Promise<{ ran: true; value: T } | { ran: false }> {
    if (this.held.has(campaignId)) return { ran: false };
    this.held.add(campaignId);
    try {
      return { ran: true, value: await run() };
    } finally {
      this.held.delete(campaignId);
    }
  }
}
