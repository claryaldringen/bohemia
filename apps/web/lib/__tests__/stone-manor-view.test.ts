import {
  dayIndexOf,
  foundVillage,
  generateLandscape,
  summarizeVillage,
  tileCenterWorld,
  villageManorId,
  type Construction,
  type Dwelling,
  type VillageState,
} from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import { sceneStoneManors } from '../stone-manor-view';
import { sceneVillage } from '../village-view-scene';

const position = { x: 5, z: 7, rotation: 0.3 };
const dwelling = (extra: Partial<Dwelling>): Dwelling =>
  ({ id: 3, type: 'dvorec-srub', position, ...extra }) as Dwelling;

type Input = Pick<VillageState, 'dwellings' | 'constructions'>;

describe('kamenné dvorce pro scénu', () => {
  it('ves bez kamenného dvorce nic', () => {
    expect(sceneStoneManors({ dwellings: [dwelling({})], constructions: [] } as Input)).toEqual([]);
  });

  it('hotový kamenný dvorec je celý, vyhořelý bez střechy', () => {
    const whole = sceneStoneManors({
      dwellings: [dwelling({ stone: true })],
      constructions: [],
    } as Input);
    expect(whole).toEqual([
      { id: 3, position, progress: { foundation: 1, walls: 1, roof: 1 }, built: true },
    ]);
    const burned = sceneStoneManors({
      dwellings: [dwelling({ stone: true, roofBurnedDay: 100 })],
      constructions: [],
    } as Input);
    expect(burned[0]?.roofBurned).toBe(true);
  });

  it('staveniště nese pec, písník a hromady jako kostel a id stavby', () => {
    const build = {
      id: 9,
      kind: 'stone-manor',
      dwellingId: 3,
      position,
      stoneManor: {
        done: {},
        limeT: 1.23456,
        kilnDone: 0,
        burnUntilDay: 50,
        kiln: { x: 10, z: 20 },
        sandPit: { x: 30, z: 40 },
        quarryId: 4,
        quarryDistanceM: 100,
        stoneFromPileM3: 0,
        prepManDays: 0,
      },
    } as unknown as Construction;
    const [m] = sceneStoneManors({
      dwellings: [dwelling({})],
      constructions: [build],
    } as Input);
    expect(m?.constructionId).toBe(9);
    expect(m?.site).toMatchObject({
      kiln: { x: 10, z: 20 },
      sandPit: { x: 30, z: 40 },
      limeT: 1.235,
      burning: true,
      kilnBuilt: false,
      quarryId: 4,
    });
  });

  it('hotový dvorec staveniště nemá', () => {
    const [m] = sceneStoneManors({
      dwellings: [dwelling({ stone: true })],
      constructions: [],
    } as Input);
    expect(m?.site).toBeUndefined();
  });

  it('nová střecha vyhořelého dvorce se nekreslí jako staveniště (kreslí se vyhořelý)', () => {
    const roof = {
      id: 9,
      kind: 'stone-manor',
      dwellingId: 3,
      position,
      stoneManor: { roofOnly: true },
    } as unknown as Construction;
    const list = sceneStoneManors({
      dwellings: [dwelling({ stone: true, roofBurnedDay: 100 })],
      constructions: [roof],
    } as Input);
    expect(list).toHaveLength(1);
    expect(list[0]?.roofBurned).toBe(true);
  });
});

describe('vzhled dvorce ve scéně vsi', () => {
  const landscape = generateLandscape(42);
  const home = tileCenterWorld(landscape, landscape.villageSite.x, landscape.villageSite.y);
  const DAY = dayIndexOf({ year: 1300, month: 5, day: 5 });

  function manorVillage(patch: Partial<Dwelling>, discoveries: VillageState['discoveries']) {
    const state = structuredClone(
      foundVillage({
        seed: 5,
        day: DAY - 10,
        dwellingPosition: { x: home.x, z: home.z, rotation: 0 },
      }),
    );
    // první zemnice zakladatelů hotová (jako withBuiltFirstDwelling v testech jádra)
    const founding = state.constructions.find((c) => c.kind === 'dwelling')!;
    state.constructions = state.constructions.filter((c) => c !== founding);
    state.dwellings.unshift({
      id: founding.dwellingId!,
      type: 'zemnice',
      builtDay: DAY - 400,
      condition: 1,
      position: { ...founding.position! },
      ...patch,
    });
    return { ...state, discoveries } as VillageState;
  }

  const scene = (s: VillageState): ReturnType<typeof sceneVillage> =>
    sceneVillage(s, landscape, DAY, summarizeVillage(s, DAY));

  it('kamenný dvorec: look stone a zdivo ve stoneManors', () => {
    const s = manorVillage({ type: 'dvorec-srub', stone: true }, { rychta: 1200 });
    const v = scene(s);
    expect(v.dwellings.find((d) => d.id === villageManorId(s))?.look).toBe('stone');
    expect(v.stoneManors).toHaveLength(1);
  });

  it('srubový dvorec po novince rychta: look rychta, bez zdiva', () => {
    const s = manorVillage({ type: 'dvorec-srub' }, { rychta: 1200 });
    const v = scene(s);
    expect(v.dwellings.find((d) => d.id === villageManorId(s))?.look).toBe('rychta');
    expect(v.stoneManors).toBeUndefined();
  });

  it('srubový dvorec před novinkou: bez vzhledu', () => {
    const s = manorVillage({ type: 'dvorec-srub' }, { rychta: 1400 });
    expect(scene(s).dwellings.find((d) => d.id === villageManorId(s))?.look).toBeUndefined();
  });
});
