import { describe, expect, it } from 'vitest';
import { relationOf, relationsOf, type HouseRelationDeps } from '../house-relations';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryWars } from './in-memory-wars';
import type { VassalTerms } from '../vassalages';

// Vztah rodu k rodu hráče dnes (world-description.md – Vztah k rodu).

const NOW = new Date('2027-03-01T00:00:00Z');

async function link(v: InMemoryVassalages, lord: string, vassal: string): Promise<string> {
  const created = await v.create({
    lordHouseId: lord,
    vassalHouseId: vassal,
    terms: {} as VassalTerms,
    origin: 'negotiation',
    sinceAt: NOW,
    sinceDay: 1,
  });
  return created.id;
}

function setup(): { deps: HouseRelationDeps; vassalages: InMemoryVassalages; wars: InMemoryWars } {
  const vassalages = new InMemoryVassalages();
  const wars = new InMemoryWars();
  return { deps: { vassalages, wars }, vassalages, wars };
}

describe('relationOf', () => {
  it('vlastní rod je own, cizí bez vztahu null', async () => {
    const { deps } = setup();
    expect(await relationOf(deps, 'me', 'me')).toBe('own');
    expect(await relationOf(deps, 'me', 'x')).toBeNull();
  });

  it('vazal kdekoli pod rodem (2 stupně dolů)', async () => {
    const { deps, vassalages } = setup();
    await link(vassalages, 'me', 'v1');
    await link(vassalages, 'v1', 'v2');
    expect(await relationOf(deps, 'me', 'v1')).toBe('vassal');
    expect(await relationOf(deps, 'me', 'v2')).toBe('vassal');
  });

  it('pán kdekoli nad rodem (2 stupně nahoru), ne jeho druhý vazal', async () => {
    const { deps, vassalages } = setup();
    await link(vassalages, 'l1', 'me');
    await link(vassalages, 'l2', 'l1');
    await link(vassalages, 'l1', 'brother');
    expect(await relationOf(deps, 'me', 'l1')).toBe('lord');
    expect(await relationOf(deps, 'me', 'l2')).toBe('lord');
    expect(await relationOf(deps, 'me', 'brother')).toBeNull();
  });

  it('nepřítel ve válce, ukončená válka neutrální', async () => {
    const { deps, wars } = setup();
    const { war } = await wars.start({
      houses: ['me', 'e'],
      startedAt: NOW,
      startedDay: 1,
      how: 'declared',
    });
    expect(await relationOf(deps, 'me', 'e')).toBe('enemy');
    await wars.end(war.id, 'peace', NOW);
    expect(await relationOf(deps, 'me', 'e')).toBeNull();
  });

  it('nepřítel má přednost před vazalem', async () => {
    const { deps, vassalages, wars } = setup();
    await link(vassalages, 'me', 'v1');
    await wars.start({ houses: ['me', 'v1'], startedAt: NOW, startedDay: 1, how: 'declared' });
    expect((await relationsOf(deps, 'me')).get('v1')).toBe('enemy');
  });

  it('ukončené vazalství je neutrální', async () => {
    const { deps, vassalages } = setup();
    const id = await link(vassalages, 'me', 'v1');
    await vassalages.end(id, 'test', NOW);
    expect(await relationOf(deps, 'me', 'v1')).toBeNull();
  });
});
