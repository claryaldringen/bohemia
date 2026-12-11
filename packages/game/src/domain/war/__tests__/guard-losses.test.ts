import { describe, expect, it } from 'vitest';
import { applyInboxDay, type VillageEventBody } from '../../village/core/inbox';
import { dynastyDay } from '../../village/people/succession';
import { DAY, trackedVillage } from '../../village/__tests__/kin-fixtures';
const PROTECTION = 'protection:v1:knezice';

// Ztráty hostů z ochrany pánem (vassalage.md – Ochrana vojskem): událost `guard-losses` do domovské
// vsi. Tažení, které ji posílalo, je zrušené (war.md – Tažení po taktech); ves ji dál umí přijmout.

describe('hosté z ochrany v boji', () => {
  it('padlý host – muž rodu – zemře doma s nástupnictvím (bez pohřbu)', () => {
    const v = trackedVillage([
      { id: 10, age: 45, sex: 'male', spouse: 11 },
      { id: 11, age: 40, sex: 'female', spouse: 10 },
      { id: 20, age: 20, sex: 'male', mother: 11, father: 10 },
    ]);
    const lord = v.people.find((p) => p.id === 10)!;
    lord.name = 'Bořivoj';
    lord.away = { kind: 'protection', hostVillageId: 'knezice', refId: PROTECTION };
    const body: VillageEventBody = {
      kind: 'guard-losses',
      campaignId: 'c1',
      villageId: 'hrad',
      fallen: [10],
      wounded: [],
      captured: [],
      captorVillageId: 'lhota',
    };
    const chronicle = applyInboxDay(v, DAY + 1, [
      { id: 'e1', villageId: 'hrad', day: DAY + 1, seq: 1, body },
    ]);
    expect(chronicle).toEqual([
      expect.objectContaining({ kind: 'death', cause: 'war', name: 'Bořivoj', personId: 10 }),
    ]);
    expect(v.people.map((p) => p.id)).toEqual([11, 20]);
    dynastyDay(v, DAY + 1);
    expect(v.dynasty?.lordId).toBe(20);
  });
});
