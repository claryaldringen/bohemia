import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { VillageState } from '../../village/types';
import type { BattleState } from '../battle';
import type { CampaignState, CampaignWorld } from '../campaign-types';
import { stepCampaign } from '../campaign';
import { campaignToJourney } from '../campaign-to-journey';
import { stepJourney } from '../journey';
import { MarchGridMemo } from '../march-grid';
import { LAUNCH, LIVE, MEADOW, campaign, member, world, worldOf } from './campaign-fixtures';

// Převod běžícího tažení na výpravu (plán 2026-12-06-groups – Úloha B10, Rozhodnutí plánu 17).

/** Tažení tří mužů jedné vsi (Lhota) na pochodu – vojvoda na koni ve skupině 0, dva pěší ve 1. */
function marching(): CampaignState {
  const start = campaign({
    members: [member(1, 0, true), member(2, 1, false), member(3, 1, false)],
    houseId: 'h1',
  });
  return stepCampaign(start, LAUNCH + 40, LIVE, worldOf()).state;
}

/** Svět výpravy: rovné mapy a domovská ves s lidmi 1–3 (nikdo nepadne). */
function journeyWorld(): CampaignWorld {
  const lhota: VillageState = village([1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' })));
  return {
    clock: world,
    landscapeOf: () => MEADOW,
    villageAt: (id) => (id === 'lhota' ? lhota : null),
    villageGone: (id) => id !== 'lhota',
    grids: new MarchGridMemo(),
  };
}

const battle = (outcome: BattleState['outcome']): BattleState => ({ outcome }) as BattleState;

describe('campaignToJourney', () => {
  it('tažení na pochodu → výprava se stejným id, lidmi, polohou, cílem a jídlem', () => {
    const s = marching();
    expect(s.phase).toBe('marching');
    const out = campaignToJourney(s, world);
    expect(out).not.toBeNull();
    const j = out!.journey;
    expect(j.id).toBe(s.id);
    expect(j.tick).toBe(s.tick);
    expect(j.day).toBe(s.day);
    expect(j.home).toEqual(s.assembly);
    expect(j.houseId).toBe(s.houseId);
    expect(j.members.map((m) => m.ref)).toEqual(s.members.map((m) => m.ref));
    expect(j.groups.map((g) => [g.id, g.party, g.cell, g.pos, g.goal, g.route])).toEqual(
      s.groups.map((g) => [g.id, g.id, g.cell, g.pos, g.goal, g.route]),
    );
    expect(j.parties.map((p) => p.phase)).toEqual(s.groups.map(() => 'out'));
    // jídlo tažení rovným dílem
    for (const m of j.members) expect(m.foodKg).toBeCloseTo(s.supplies.foodKg / 3, 9);
    const lord = j.members.find((m) => m.ref.personId === 1)!;
    expect(lord).toMatchObject({ lord: true, mounted: true, horse: 'ridden', line: true });
    expect(j.members.filter((m) => m.lord)).toHaveLength(1);
    expect(out!.villageEvents).toEqual([]);
    // výprava jde dál ke stejnému cíli
    const next = stepJourney(j, j.tick + 400, [], journeyWorld());
    expect(next.waiting).toBeNull();
    expect(next.state.phase).toBe('out');
    const moved = next.state.groups.find((g) => g.id === 1)!;
    expect(moved.pos).not.toEqual(j.groups.find((g) => g.id === 1)!.pos);
  });

  it('v nájezdu a v boji null, po boji převod se ztrátami a kořistí', () => {
    const s = marching();
    expect(campaignToJourney({ ...s, phase: 'raiding' }, world)).toBeNull();
    expect(campaignToJourney({ ...s, battle: battle('ongoing') }, world)).toBeNull();
    // boj skončil, výsledek nájezdu ještě neodešel
    expect(campaignToJourney({ ...s, battle: battle('withdrawn') }, world)).toBeNull();
    const after: CampaignState = {
      ...s,
      phase: 'returning',
      returnReason: 'arrived',
      battle: battle('attackers'),
      raidDay: s.day,
      members: s.members.map((m) =>
        m.ref.personId === 2
          ? { ...m, status: 'fallen' }
          : m.ref.personId === 3
            ? { ...m, wounded: true, woundedDay: s.day }
            : m,
      ),
      groups: s.groups.map((g) => ({ ...g, arrived: true })),
      loot: {
        foodKg: 30,
        herd: 2,
        detail: {
          grainKg: 20,
          legumesKg: 0,
          meatKg: 10,
          cheeseKg: 0,
          livestock: { sheep: 2, goat: 0, pig: 0, cow: 0 },
        },
      },
    };
    const out = campaignToJourney(after, world)!;
    const j = out.journey;
    expect(j.members.map((m) => m.ref.personId)).toEqual([1, 3]);
    expect(j.members.find((m) => m.ref.personId === 3)).toMatchObject({ wounded: true });
    expect(j.parties.every((p) => p.phase === 'returning')).toBe(true);
    expect(j.groups.every((g) => !g.arrived)).toBe(true);
    for (const m of j.members) expect(m.lootKg).toBe(15);
    expect(j.lootFood).toEqual({ grainKg: 20, legumesKg: 0, meatKg: 10, cheeseKg: 0 });
    expect(j.herd).toEqual({ group: 0, livestock: { sheep: 2, goat: 0, pig: 0, cow: 0 } });
    // padlý vesničan a raněný – ves je dostane hned (tažení by je hlásilo až návratem)
    expect(out.villageEvents.map((e) => [e.villageId, e.day, e.body])).toEqual([
      [
        'lhota',
        s.day + 1,
        { kind: 'journey-casualty', journeyId: s.id, personId: 2, outcome: 'dead', by: 'army' },
      ],
      [
        'lhota',
        s.day + 1,
        { kind: 'journey-casualty', journeyId: s.id, personId: 3, outcome: 'wounded', by: 'army' },
      ],
    ]);
  });

  it('skončené tažení a tažení s muži z víc vsí se nepřevede', () => {
    const s = marching();
    expect(campaignToJourney({ ...s, phase: 'done' }, world)).toBeNull();
    const mixed = campaign({ houseId: 'h1' });
    expect(mixed.members.some((m) => m.ref.villageId !== mixed.assembly.villageId)).toBe(true);
    expect(campaignToJourney(mixed, world)).toBeNull();
  });

  it('vstup nemění a jména a dovednosti bere ze vsi', () => {
    const s = marching();
    const before = JSON.stringify(s);
    const people = new Map(
      [1, 2, 3].map((id) => [id, { ...kin({ id, age: 30, sex: 'male' }), name: `Muž ${id}` }]),
    );
    const j = campaignToJourney(s, world, people)!.journey;
    expect(JSON.stringify(s)).toBe(before);
    expect(j.members.map((m) => m.name)).toEqual(['Muž 1', 'Muž 2', 'Muž 3']);
    expect(j.members.every((m) => m.bornDay === people.get(m.ref.personId)!.bornDay)).toBe(true);
  });
});
