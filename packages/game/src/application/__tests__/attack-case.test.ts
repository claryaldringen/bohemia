import { describe, expect, it } from 'vitest';
import type { VillageState } from '../../domain/village';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import { attackCaseOf, type AttackCaseDeps } from '../attack-case';
import type { House } from '../houses';
import type { Vassalage } from '../vassalages';
import type { VillageRecord } from '../villages';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';

// Druh útoku z doručení boje (plán 2026-12-11-peace-pledge – Úloha 1).

const NOW = new Date('2027-03-01T00:00:00Z');

/** Ves s vojvodou `lordId` (stav z fixtur, dynastie přepsaná). */
function villageWithLord(lordId: number): VillageState {
  return village([kin({ id: lordId, age: 30, sex: 'male' })], undefined, {
    dynasty: { lordId, lords: [] },
  });
}

interface Setup {
  deps: AttackCaseDeps;
  head: House;
  other: House;
  lord: House;
  home: VillageRecord;
  far: VillageRecord;
  oath: (lordHouseId: string, vassalHouseId: string) => Promise<Vassalage>;
}

async function setup(): Promise<Setup> {
  const houses = new InMemoryHouses();
  const villages = new InMemoryVillages();
  const vassalages = new InMemoryVassalages();
  const head = await houses.create({ playerId: 'p1', kind: 'player', createdAt: NOW });
  const other = await houses.create({ playerId: 'p2', kind: 'player', createdAt: NOW });
  const lord = await houses.create({ playerId: 'p3', kind: 'player', createdAt: NOW });
  const home = await villages.add('s1', 'Domov', villageWithLord(1));
  const far = await villages.add('s2', 'Daleko', villageWithLord(7));
  await houses.setLord(head.id, { villageId: home.id, personId: 1 });
  const oath = (lordHouseId: string, vassalHouseId: string) =>
    vassalages.create({
      lordHouseId,
      vassalHouseId,
      terms: {},
      origin: 'negotiation',
      sinceAt: NOW,
      sinceDay: 1,
    });
  return { deps: { houses, villages, vassalages }, head, other, lord, home, far, oath };
}

describe('attackCaseOf', () => {
  it('cizí rod bez společného pána – outside; zápis bez vsi nevadí', async () => {
    const s = await setup();
    const r = await attackCaseOf(s.deps, { defenderHouseId: s.other.id, day: 5 }, s.head.id);
    expect(r).toEqual({ kind: 'outside', commonLordId: null });
  });

  it('dva vazalé téhož pána – fellows se jménem pána', async () => {
    const s = await setup();
    await s.oath(s.lord.id, s.head.id);
    await s.oath(s.lord.id, s.other.id);
    const r = await attackCaseOf(s.deps, { defenderHouseId: s.other.id, day: 5 }, s.head.id);
    expect(r).toEqual({ kind: 'fellows', commonLordId: s.lord.id });
  });

  it('vlastní rod: vlastní ves hlavy, zápis bez vsi i neznámá ves – own', async () => {
    const s = await setup();
    const at = (defenderVillageId?: string) =>
      attackCaseOf(
        s.deps,
        { defenderHouseId: s.head.id, day: 5, ...(defenderVillageId ? { defenderVillageId } : {}) },
        s.head.id,
      );
    expect((await at(s.home.id)).kind).toBe('own');
    expect((await at()).kind).toBe('own');
    expect((await at('neexistuje')).kind).toBe('own');
  });

  it('vlastní rod: ves s jiným vojvodou – inside', async () => {
    const s = await setup();
    const r = await attackCaseOf(
      s.deps,
      { defenderHouseId: s.head.id, defenderVillageId: s.far.id, day: 5 },
      s.head.id,
    );
    expect(r).toEqual({ kind: 'inside', commonLordId: null });
  });
});
