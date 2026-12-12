import { describe, expect, it, vi } from 'vitest';
import { dateOfDayIndex } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import type { VillageState } from '../../domain/village';
import {
  DAY,
  YEAR,
  trackedVillage,
  type KinSpec,
} from '../../domain/village/__tests__/kin-fixtures';
import { familyTree } from '../family-tree';
import { resolvePlayerSuccession } from '../player-succession';
import { InMemoryCredits } from './in-memory-credits';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Rodokmen rodu hráče (family-tree.md – Rod – rodokmen; plán 2026-12-12-family-tree – Úloha 5):
// převod historie hlav, strom rodu s vládami hlav a načtení všech vsí rodu.

const PLAYER = 'hrac-1';
/** Den nástupu zakladatele – dvacet let před `DAY`. */
const FOUNDED = DAY - Math.round(20 * YEAR);
const year = (day: number): number => dateOfDayIndex(day).year;

/** Ves hlavy 10 (40 let) se dvěma manželkami a syny; vojvodou od `FOUNDED`. */
function headVillage(extra: KinSpec[] = []): VillageState {
  const s = trackedVillage([
    { id: 10, age: 40, sex: 'male', spouse: 11 },
    { id: 11, age: 35, sex: 'female', spouse: 10 },
    { id: 12, age: 38, sex: 'female', spouse: 10 },
    { id: 20, age: 15, sex: 'male', father: 10, mother: 11 },
    { id: 21, age: 12, sex: 'female', father: 10, mother: 11 },
    ...extra,
  ]);
  for (const p of s.people) p.name = `Člověk ${p.id}`;
  s.dynasty!.lords[0]!.fromDay = FOUNDED;
  return s;
}

async function world(states: VillageState[]) {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const house = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: new Date(0) });
  const ids: string[] = [];
  for (const [i, state] of states.entries()) {
    const settlement =
      i === 0
        ? await settlements.seatAtOrigin({
            ownerId: PLAYER,
            landscapeSeed: 11,
            layerVersions: CURRENT_LAYER_VERSIONS,
          })
        : (await settlements.create({
            ownerId: PLAYER,
            landscapeSeed: 11 + i,
            layerVersions: CURRENT_LAYER_VERSIONS,
            worldCell: { x: i, y: 0 },
          }))!;
    ids.push((await villages.add(settlement.id, `V${i}`, state)).id);
  }
  if (ids[0] !== undefined) await houses.setLord(house.id, { villageId: ids[0], personId: 10 });
  return { deps: { houses, settlements, villages }, ids, house };
}

const tree = (w: Awaited<ReturnType<typeof world>>, today = DAY) =>
  familyTree(w.deps, { playerId: PLAYER, today });

describe('familyTree – rodokmen rodu hráče', () => {
  it('rod bez vsi – prázdná historie i strom', async () => {
    const w = await world([]);
    expect(await tree(w)).toEqual({ unknownHeads: [], tree: [] });
  });

  it('nový rod: hlava s vládou od nástupu, manželky (hlavní první) a děti s věkem', async () => {
    const w = await world([headVillage()]);
    const data = await tree(w);
    expect(data.unknownHeads).toEqual([]);
    expect(data.tree).toEqual([
      {
        depth: 0,
        fatherIndex: null,
        living: { name: 'Člověk 10', sex: 'male', age: 40 },
        name: null,
        reign: { fromYear: year(FOUNDED), toYear: null },
        senior: false,
        wives: [
          { name: 'Člověk 11', sex: 'female', age: 35 },
          { name: 'Člověk 12', sex: 'female', age: 38 },
        ],
      },
      {
        depth: 1,
        fatherIndex: 0,
        living: { name: 'Člověk 20', sex: 'male', age: 15 },
        name: null,
        reign: null,
        senior: false,
        wives: [],
      },
      {
        depth: 1,
        fatherIndex: 0,
        living: { name: 'Člověk 21', sex: 'female', age: 12 },
        name: null,
        reign: null,
        senior: false,
        wives: [],
      },
    ]);
    expect(await w.deps.houses.lordHistory(w.house.id)).toEqual([
      { fromDay: FOUNDED, toDay: null, name: null, lord: { villageId: w.ids[0], personId: 10 } },
    ]);
  });

  it('senior rodu má značku (stolec)', async () => {
    const w = await world([headVillage()]);
    await w.deps.houses.setSenior(w.house.id, { villageId: w.ids[0]!, personId: 10 });
    expect((await tree(w)).tree.map((m) => m.senior)).toEqual([true, false, false]);
  });

  it('převod historie jen jednou – druhé otevření už nic nevkládá', async () => {
    const w = await world([headVillage()]);
    const fill = vi.spyOn(w.deps.houses, 'fillLordHistory');
    await tree(w);
    await tree(w);
    expect(fill).toHaveBeenCalledTimes(1);
    expect(await w.deps.houses.lordHistory(w.house.id)).toHaveLength(1);
  });

  it('po smrti hlavy: zemřelý se jménem a roky vlády, nástupce vládne dnes', async () => {
    const s = headVillage();
    const dead = s.dynasty!.lords[0]!;
    dead.toDay = DAY;
    dead.name = 'Bořivoj';
    s.people = s.people.filter((p) => p.id !== 10);
    s.dynasty!.lordId = 20;
    s.dynasty!.lords.push({ id: 20, fromDay: DAY });
    s.lastDay = DAY + 40;
    const w = await world([s]);
    const succession = { notices: new InMemoryNotices(), successionCredits: new InMemoryCredits() };
    await resolvePlayerSuccession(
      { ...w.deps, ...succession },
      { playerId: PLAYER, today: DAY + 40 },
    );
    const data = await tree(w, DAY + 40);
    expect(data.tree.map((m) => [m.depth, m.living?.name ?? `†${m.name ?? '?'}`, m.reign])).toEqual(
      [
        [0, '†Bořivoj', { fromYear: year(FOUNDED), toYear: year(DAY) }],
        [1, 'Člověk 20', { fromYear: year(DAY), toYear: null }],
        [1, 'Člověk 21', null],
      ],
    );
  });

  it('načte všechny vsi rodu: dcera zemřelého syna ve vsi bez mužů rodu je ve stromu', async () => {
    const mother = headVillage();
    mother.ancestors = [{ id: 25, fatherId: 10 }];
    // ves založená z osadníků mateřské vsi – čísla pod 50 patří mateřské vsi
    const daughterVillage = trackedVillage([{ id: 60, age: 9, sex: 'female', father: 25 }]);
    daughterVillage.dynasty = { lordId: null, lords: [] };
    const w = await world([mother, daughterVillage]);
    w.deps.villages.records.get(w.ids[1]!)!.state.foundedFrom = {
      villageId: w.ids[0]!,
      firstId: 50,
    };
    const data = await tree(w);
    expect(data.tree.map((m) => [m.depth, m.living?.age ?? `†${m.name ?? '?'}`])).toEqual([
      [0, 40],
      [1, 15],
      [1, 12],
      [1, '†?'],
      [2, 9],
    ]);
  });

  it('hlava z historie, kterou strom nezná, jde do řady nad stromem', async () => {
    const w = await world([headVillage()]);
    await w.deps.houses.fillLordHistory(w.house.id, [
      {
        fromDay: FOUNDED - Math.round(30 * YEAR),
        toDay: FOUNDED,
        name: 'Praotec',
        lord: { villageId: 'ztracena-ves', personId: 3 },
      },
      { fromDay: FOUNDED, toDay: null, name: null, lord: { villageId: w.ids[0]!, personId: 10 } },
    ]);
    const data = await tree(w);
    expect(data.unknownHeads).toEqual([
      {
        name: 'Praotec',
        reign: { fromYear: year(FOUNDED - Math.round(30 * YEAR)), toYear: year(FOUNDED) },
      },
    ]);
    expect(data.tree[0]?.reign).toEqual({ fromYear: year(FOUNDED), toYear: null });
  });

  it('hlava na cestě (ve své vsi není) – prázdný strom', async () => {
    const w = await world([headVillage()]);
    await w.deps.houses.setLord(w.house.id, { villageId: w.ids[0]!, personId: 99 });
    expect(await tree(w)).toEqual({ unknownHeads: [], tree: [] });
  });

  it('měření: rod s 30 vsemi po 150 lidech', async () => {
    const states = Array.from({ length: 30 }, (_, i) => {
      const specs: KinSpec[] = Array.from({ length: 145 }, (_, k) => ({
        id: 100 + k,
        age: 5 + (k % 50),
        sex: k % 2 === 0 ? 'male' : 'female',
        father: k % 3 === 0 ? 10 : 90 + (k % 7),
      }));
      const s = headVillage(specs);
      if (i > 0) s.foundedFrom = { villageId: 'mateřská', firstId: 100 };
      return s;
    });
    const w = await world(states);
    const started = performance.now();
    const data = await tree(w);
    const ms = performance.now() - started;
    console.log(
      `familyTree – 30 vsí po 150 lidech: ${ms.toFixed(1)} ms, ${data.tree.length} řádků`,
    );
    expect(data.tree.length).toBeGreaterThan(30);
  });
});
