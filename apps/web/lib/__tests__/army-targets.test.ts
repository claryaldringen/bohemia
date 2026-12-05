import { describe, expect, it } from 'vitest';
import { patrolTargetViews, targetKeyOf, targetLabelOf, type ArmyTargetView } from '../army-view';
import { parseCampaignPlanInput } from '../army-input';

// Panel Vojsko – cíl hlídka (patrols.md – Vojsko proti hlídce): cizí hlídky na mapách vsí hráče
// a tvar plánu s klíčem hlídky. Smí-li rod hlídku napadnout, ověří use-case `planCampaign`.

const OWN = 'house-own';
const point = (
  key: string,
  houseId: string,
  cell = { x: 2, y: 3 },
  homeVillageId = 'village-foe',
): { key: string; houseId: string; cell: { x: number; y: number }; homeVillageId: string } => ({
  key,
  houseId,
  cell,
  homeVillageId,
});
const maps = new Map([['2,3', 'Vlkov']]);

describe('patrolTargetViews', () => {
  it('cizí hlídka na mapě vsi hráče je cíl s domovskou vsí a klíčem bodu', () => {
    const targets = patrolTargetViews({
      points: [point('j1:0', 'house-foe')],
      ownHouseId: OWN,
      maps,
      lords: new Map([['house-foe', 'Boleslav']]),
    });
    expect(targets).toEqual([
      {
        villageId: 'village-foe',
        houseId: 'house-foe',
        name: 'Hlídka rodu Boleslav na mapě Vlkov',
        lordName: 'Boleslav',
        patrolKey: 'j1:0',
      },
    ]);
  });

  it('vlastní hlídka, hlídka mimo mapy hráče a hlídka skončeného rodu cílem nejsou', () => {
    const targets = patrolTargetViews({
      points: [
        point('own:0', OWN),
        point('far:0', 'house-foe', { x: 9, y: 9 }),
        point('dead:0', 'house-dead'),
      ],
      ownHouseId: OWN,
      maps,
      lords: new Map([['house-foe', 'Boleslav']]),
    });
    expect(targets).toEqual([]);
  });

  it('každé místo hlídání zvlášť – stejný popis dostane pořadí; rod bez jména', () => {
    const targets = patrolTargetViews({
      points: [point('j1:0', 'house-foe'), point('j1:1', 'house-foe')],
      ownHouseId: OWN,
      maps,
      lords: new Map([['house-foe', null]]),
    });
    expect(targets.map((t) => [t.patrolKey, t.name])).toEqual([
      ['j1:0', 'Hlídka rodu bez jména na mapě Vlkov'],
      ['j1:1', 'Hlídka rodu bez jména na mapě Vlkov (2)'],
    ]);
  });
});

describe('targetKeyOf a targetLabelOf', () => {
  const village: ArmyTargetView = {
    villageId: 'v1',
    houseId: 'h1',
    name: 'Lhota',
    lordName: 'Vratislav',
    patrolKey: null,
  };
  const patrol: ArmyTargetView = {
    villageId: 'v1',
    houseId: 'h1',
    name: 'Hlídka rodu Vratislav na mapě Vlkov',
    lordName: 'Vratislav',
    patrolKey: 'j1:0',
  };

  it('ves – id vsi a jméno s hlavou rodu; hlídka – klíč bodu a její popis', () => {
    expect(targetKeyOf(village)).toBe('v1');
    expect(targetLabelOf(village)).toBe('Lhota (Vratislav)');
    expect(targetLabelOf({ ...village, lordName: null })).toBe('Lhota');
    expect(targetKeyOf(patrol)).toBe('j1:0');
    expect(targetLabelOf(patrol)).toBe('Hlídka rodu Vratislav na mapě Vlkov');
  });
});

describe('parseCampaignPlanInput – cíl hlídka', () => {
  const plan = {
    commander: { villageId: 'a', personId: 1 },
    deputy: null,
    villages: [{ villageId: 'a', lineMen: [1], villagers: [], forced: [] }],
    assemblyVillageId: 'a',
    targetVillageId: 'village-foe',
    groups: 'together',
    surrendered: 'lead',
    food: 25,
  };

  it('bez klíče hlídky je cílem ves – plán klíč nenese', () => {
    const parsed = parseCampaignPlanInput({ plan });
    expect(parsed?.plan.targetVillageId).toBe('village-foe');
    expect(parsed?.plan).not.toHaveProperty('targetPatrolKey');
    expect(
      parseCampaignPlanInput({ plan: { ...plan, targetPatrolKey: null } })?.plan,
    ).not.toHaveProperty('targetPatrolKey');
  });

  it('s klíčem hlídky ho plán nese vedle domovské vsi', () => {
    const parsed = parseCampaignPlanInput({ plan: { ...plan, targetPatrolKey: 'j1:0' } });
    expect(parsed?.plan.targetPatrolKey).toBe('j1:0');
    expect(parsed?.plan.targetVillageId).toBe('village-foe');
  });

  it('odmítne klíč, který není neprázdný řetězec do 64 znaků', () => {
    for (const bad of ['', 7, 'x'.repeat(65), {}]) {
      expect(parseCampaignPlanInput({ plan: { ...plan, targetPatrolKey: bad } })).toBeNull();
    }
  });
});
