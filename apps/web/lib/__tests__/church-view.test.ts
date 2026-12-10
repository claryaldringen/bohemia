import { describe, expect, it } from 'vitest';
import {
  CHURCH,
  CHURCH_NO_LODGE,
  churchRoofCost,
  CHURCH_NO_QUARRY,
  churchCapacity,
  churchyardGraves,
  defaultChurchDims,
  type ChurchSite,
  type VillageState,
} from '@bohemia/game';
import { churchBuildChoices, churchesOf, sceneChurches } from '../church-view';
import { selectionDetails } from '../selection-details';
import type { SceneVillage, VillageView } from '../village-view';

const position = { x: 10, z: 20, rotation: Math.PI / 6 };
const site: ChurchSite = {
  type: 'rotunda',
  dims: defaultChurchDims('rotunda'),
  done: { quarry: 1e6, sand: 1e6, foundation: 1e6 },
  limeT: 0,
  kilnDone: 0,
  kiln: { x: 0, z: 0 },
  sandPit: { x: 0, z: 0 },
  quarryId: 7,
  quarryDistanceM: 300,
  stoneFromPileM3: 0,
  prepManDays: 0,
};
const construction = {
  id: 40,
  kind: 'church',
  startedDay: 0,
  cost: 100,
  done: 0,
  dwellingType: null,
  position,
  dwellingId: null,
  fieldId: null,
  church: site,
};
const people = [
  { id: 1, bornDay: 0, dwellingId: 1, sex: 'male', mason: 'builder' },
  { id: 2, bornDay: 0, dwellingId: 1, sex: 'male', mason: 'stonemason' },
];
const village = (extra: Partial<Record<string, unknown>>): VillageState =>
  ({
    people,
    constructions: [],
    lodge: { circle: 'carolingian', invitedDay: 0 },
    faith: { rodBaptizedDay: 0 },
    ...extra,
  }) as unknown as VillageState;

describe('kostely v pohledu vsi', () => {
  it('ves bez kostela – nic', () => {
    expect(sceneChurches(village({}))).toEqual([]);
    expect(churchesOf(village({}))).toEqual({});
  });

  it('staveniště jde do scény s postupem a do panelu po druzích práce s chybějícím mistrem', () => {
    const state = village({ constructions: [construction] });
    const [scene] = sceneChurches(state);
    expect(scene).toMatchObject({ id: 40, type: 'rotunda', position, decorated: false });
    expect(scene!.progress.foundation).toBe(1);
    expect(scene!.progress.walls).toBe(0);
    // staveniště nese pec, písník a hromady; pálení zatím neběží
    expect(scene!.site).toMatchObject({ kiln: { x: 0, z: 0 }, burning: false, kilnBuilt: false });
    expect(scene!.site?.stone).toBe(1);
    expect(scene).toMatchObject({ built: false, priest: false, graves: 0 });
    const panel = churchesOf(state).churches![0]!;
    expect(panel.built).toBe(false);
    expect(panel.site?.work.quarry).toBe(1);
    expect(panel.site?.work.walls).toBe(0);
    // vápeník chybí – vápno se nepálí
    expect(panel.site?.blocked).toBe('limeBurner');
    expect(panel.capacity).toBe(churchCapacity('rotunda', site.dims));
    expect(panel.coverage).toBe(0);
    expect(panel.graves).toEqual({ used: 0, total: churchyardGraves('rotunda', site.dims) });
  });

  it('dostavěný kostel s výzdobou ve stavbě se kreslí jednou (podle staveniště)', () => {
    const church = {
      id: 40,
      type: 'rotunda',
      dims: site.dims,
      position,
      finishedDay: 5,
      priestId: 9,
    };
    const state = village({ constructions: [construction], churches: [church] });
    expect(sceneChurches(state)).toHaveLength(1);
    const panel = churchesOf(state).churches![0]!;
    expect(panel).toMatchObject({ built: true, priest: true });
    const done = village({ churches: [{ ...church, decoratedDay: 9 }] });
    expect(sceneChurches(done)[0]).toMatchObject({ decorated: true, progress: { decor: 1 } });
  });

  it('vyhořelý kostel (plán 2026-12-10-church-attack – Úloha 10): roofBurned ve scéně i v panelu', () => {
    const church = {
      id: 40,
      type: 'rotunda',
      dims: site.dims,
      position,
      finishedDay: 5,
      priestId: 9,
    };
    const whole = village({ churches: [church] });
    expect(sceneChurches(whole)[0]!.roofBurned).toBeUndefined();
    expect(churchesOf(whole).churches![0]!.roofBurned).toBeUndefined();
    const burned = village({ churches: [{ ...church, roofBurnedDay: 30 }] });
    expect(sceneChurches(burned)[0]).toMatchObject({ built: true, roofBurned: true });
    // den zřícení – scéna v něm nechá střechu dohořívat mezi zdmi (Úloha 12)
    expect(sceneChurches(burned)[0]!.roofBurnedDay).toBe(30);
    expect(churchesOf(burned).churches![0]).toMatchObject({ built: true, roofBurned: true });
    // vyhořel během výzdoby – kreslí se podle staveniště, i tak bez střechy
    const decor = village({
      constructions: [construction],
      churches: [{ ...church, roofBurnedDay: 30 }],
    });
    expect(sceneChurches(decor)[0]!.roofBurned).toBe(true);
  });

  it('nová střecha (plán 2026-12-10-church-attack, Úloha 13): cena v panelu, staveniště jen střechou, ve scéně kostel jednou', () => {
    const church = {
      id: 40,
      type: 'rotunda',
      dims: site.dims,
      position,
      finishedDay: 5,
      priestId: 9,
      roofBurnedDay: 30,
    };
    const burned = village({ churches: [church] });
    const roof = churchRoofCost('rotunda', site.dims);
    expect(churchesOf(burned).churches![0]!.newRoof).toEqual({
      manDays: roof.work.roof,
      logs: Math.ceil(roof.woodKg / CHURCH.woodKgPerLog - 1e-9),
      blocked: null,
    });
    // bez stavbyvedoucího důvod jako na serveru; kostel se střechou tlačítko nemá
    const noBuilder = village({ churches: [church], people: [people[1]] });
    expect(churchesOf(noBuilder).churches![0]!.newRoof?.blocked).toBe(CHURCH_NO_LODGE);
    const { roofBurnedDay: _b, ...roofed } = church;
    void _b;
    expect(churchesOf(village({ churches: [roofed] })).churches![0]!.newRoof).toBeUndefined();
    // střecha se staví – v panelu postup střechy, ve scéně vyhořelý kostel bez staveniště
    const roofSite = { ...construction, church: { ...site, done: { roof: 1 }, roofOnly: true } };
    const building = village({ constructions: [roofSite], churches: [church] });
    const panel = churchesOf(building).churches![0]!;
    expect(panel.newRoof).toBeUndefined();
    expect(panel.site?.roofOnly).toBe(true);
    expect(panel.site!.work.roof).toBeGreaterThan(0);
    const scene = sceneChurches(building);
    expect(scene).toHaveLength(1);
    expect(scene[0]).toMatchObject({ id: 40, built: true, roofBurned: true });
    expect(scene[0]!.site).toBeUndefined();
  });

  it('nabídka kostelů je prázdná, dokud rod nepřijal křesťanství, po křtu je vidět', () => {
    expect(churchBuildChoices(village({ faith: undefined }))).toEqual([]);
    expect(churchBuildChoices(village({ faith: {} }))).toEqual([]);
    expect(
      churchBuildChoices(village({ faith: { rodBaptizedDay: 5 } })).map((c) => c.kind),
    ).toEqual(['church-small', 'church-large']);
  });

  it('nabídka: typy okruhu huti; bez huti a bez lomu důvod jako na serveru', () => {
    const none = churchBuildChoices(village({ lodge: undefined, people: [] }));
    expect(none.map((c) => c.blocked)).toEqual([CHURCH_NO_LODGE, CHURCH_NO_LODGE]);
    const noQuarry = churchBuildChoices(village({}));
    expect(noQuarry.map((c) => c.type)).toEqual(['apse', 'rotunda']);
    expect(noQuarry[0]!.blocked).toBe(CHURCH_NO_QUARRY);
    const ready = churchBuildChoices(
      village({ quarries: [{ outcropId: 7, x: 0, z: 0, rotation: 0, builtDay: 0 }] }),
    );
    expect(ready.map((c) => c.blocked)).toEqual([null, null]);
  });
});

describe('výběr kostela', () => {
  it('panel staveniště jde zrušit; dostavěný kostel ne', () => {
    const state = village({ constructions: [construction] });
    const scene = {
      dwellings: [],
      fields: [],
      churches: sceneChurches(state),
    } as unknown as SceneVillage;
    const view = {
      ...churchesOf(state),
      constructions: [{ id: 40, kind: 'church', cancellable: true }],
    } as unknown as VillageView;
    expect(selectionDetails(view, scene, { kind: 'church', id: 40 })).toMatchObject({
      kind: 'church',
      id: 40,
      cancelConstructionId: 40,
    });
    expect(selectionDetails(view, scene, { kind: 'church', id: 41 })).toBeNull();
  });
});
