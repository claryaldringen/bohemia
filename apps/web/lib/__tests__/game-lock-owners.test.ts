import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  mapShare: undefined as object | undefined,
  partnerQueries: 0,
  finds: 0,
}));

vi.mock('server-only', () => ({}));
vi.mock('../db', () => ({
  getDatabase: (): object => ({}),
  getPlayerLock: (): object => ({}),
}));
vi.mock('@bohemia/db', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createSettlementRepository: (): object => ({
    listActive: (): Promise<unknown[]> => Promise.resolve([{ id: 's1' }]),
  }),
  createVillageRepository: (): object => ({
    find: (): Promise<unknown> => {
      fake.finds++;
      return Promise.resolve({
        id: 'v1',
        settlementId: 's1',
        state: fake.mapShare ? { mapShare: fake.mapShare } : {},
      });
    },
    mapPartnerOwnersOf: (): Promise<Map<string, string>> => {
      fake.partnerQueries++;
      return Promise.resolve(new Map([['s1', 'druhy']]));
    },
  }),
}));
vi.mock('@bohemia/server', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  cachedVillages: (repo: object): object => repo,
}));
vi.mock('@bohemia/game', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findPlayerVillage: async (
    deps: { villages: { find: (id: string) => Promise<unknown> } },
    input: { villageId: string },
  ): Promise<unknown> => ({ village: await deps.villages.find(input.villageId) }),
}));

import { lockOwnersOf, lockOwnersOfPlayer } from '../game';

describe('lockOwnersOf – zámky obou pánů dvojice', () => {
  beforeEach(() => {
    fake.mapShare = undefined;
    fake.partnerQueries = 0;
    fake.finds = 0;
  });

  it('jediná ves chce jeden zámek a nedotazuje se na druhou ves', async () => {
    expect(await lockOwnersOf('hrac', 'v1')).toEqual(['hrac']);
    expect(fake.partnerQueries).toBe(0);
    expect(fake.finds).toBe(1);
  });

  it('ves dvojice chce zámky obou pánů', async () => {
    fake.mapShare = { villageId: 'v1', host: true };
    expect(await lockOwnersOf('hrac', 'v1')).toEqual(['hrac', 'druhy']);
    expect(fake.partnerQueries).toBe(1);
  });

  it('operace nad vsemi hráče chce zámky držitelů druhých vsí jeho sídel', async () => {
    expect(await lockOwnersOfPlayer('hrac')).toEqual(['hrac', 'druhy']);
  });
});
