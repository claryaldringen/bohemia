import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundField, foundVillage } from '../../core/actions';
import {
  refreshWalkDistances,
  routeMapKey,
  walkKeyOf,
  routeTreesDay,
  withoutStoredRoutes,
  withoutWalkStages,
} from '../village';
import { advanceVillage } from '../../core/simulate';
import { placesDay } from '../village-places';
import { partStage } from '../../core/summary';
import type { LaborShare, Person, VillageState } from '../../types';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Otisk mapy chůze a trasy vsi (paths.md – Stálé trasy, pravidlo 5; building-paths.md – pravidlo 7):
// trasy domácností se od Úlohy 13 plánu cest ke stavbám neukládají – ve stavu je jen otisk, den
// přepočtu, otisk obsazenosti a návštěvy staveb. Přepočet jen se změnou mapy, obsazenost a 1. den
// v měsíci jen převáží návštěvy.

const DAY = dayIndexOf({ year: 600, month: 6, day: 1 });
const YEAR = 365.25;
const JULY = dayIndexOf({ year: 600, month: 7, day: 1 });

/** Ves s hotovou zemnicí v (−60, −40), dvěma páry dospělých a polem na východě. */
function withField(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 3, day: DAY, dwellingPosition: { x: -60, z: -40, rotation: 0 } }),
  );
  const adult = (id: number, years: number): Person => ({
    id,
    bornDay: DAY - Math.ceil(years * YEAR),
    dwellingId: 1,
  });
  s.people = [adult(2, 25), adult(3, 25), adult(4, 22), adult(5, 21)];
  s.constructions = [];
  s.storesKg = 4000;
  s.dwellings[0]!.builtDay = DAY - 20 * 365;
  const cells = [12, 13, 14, 15, 16].map((x) => ({ x, y: 7 }));
  const out = foundField(s, DAY, {
    parts: cells.map((cell) => {
      const cx = -142.5 + cell.x * 15;
      const cz = -142.5 + cell.y * 15;
      return {
        cell,
        areaM2: 225,
        distanceM: Math.hypot(cx + 60, cz + 40),
        naturalFertility: 60,
        surface: 'meadow' as const,
        obstacleCost: 0,
      };
    }),
  });
  // ves už má místo pro vodu a lesní místo s cestami (building-paths.md – Martin 5. 12. 2026) – jinak
  // je založí první den a mapa tras se změní 1. dne dalšího měsíce
  placesDay(out, DAY, LANDSCAPE, null);
  // pole už je posouzené (cesta k okraji vzdáleného pole – building-paths.md, Martin 5. 12. 2026) –
  // jinak by k němu prvním dnem zakládání vznikla cesta a mapa tras se změnila 1. dne dalšího měsíce
  for (const f of out.fields) f.roadDone = true;
  return out;
}

describe('přepočet jen při změně mapy (paths.md – Stálé trasy, pravidlo 5)', () => {
  it('zasetí, sklizeň a zakládání dílu otisk nemění; 1. den v měsíci bez změny mapy také', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const routes = s.routes!;
    const key = routeMapKey(s, DAY + 3);
    const [a, b, c] = s.parts.filter((p) => p.cell);
    a!.state = 'sown';
    b!.state = 'ready';
    c!.state = 'founding';
    expect(routeMapKey(s, DAY + 4)).toBe(key);
    refreshWalkDistances(s, DAY + 4, LANDSCAPE, null);
    expect(s.routes).toBe(routes);
    a!.state = 'fallow';
    refreshWalkDistances(s, JULY, LANDSCAPE, null);
    // měsíční kontrola: nic se nepřepočítalo (den přepočtu stejný), nanejvýš se převážily návštěvy
    expect(s.routes!.day).toBe(routes.day);
    expect(s.routes!.key).toBe(routes.key);
  }, 30_000);

  // Otázka 9 plánu cest ke stavbám – Martin 6. 12. 2026: „ano, hned“ (dřív 1. den dalšího měsíce –
  // Martin 8. 11. 2026)
  it('umístění pole a obydlí přepočítá vzdálenosti hned, v půli měsíce', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const routes = s.routes!;
    const key = routeMapKey(s, DAY + 4);
    const part = s.parts.find((p) => p.cell)!;
    s.parts.push({ ...part, id: 999, cell: { x: 12, y: 8 } });
    expect(routeMapKey(s, DAY + 4)).not.toBe(key);
    refreshWalkDistances(s, DAY + 4, LANDSCAPE, null);
    expect(s.routes!.day).toBe(DAY + 4);
    expect(s.walkLayoutKey).toBe(walkKeyOf(s, DAY + 4));
    expect(s.walkLayoutKey).not.toBe(routes.key);
    expect(s.parts.find((p) => p.id === 999)!.walkDistanceM).toBeDefined();
    const house = s.dwellings[0]!;
    s.dwellings.push({ ...house, id: 998, position: { x: -30, z: -55, rotation: 0 } });
    refreshWalkDistances(s, DAY + 5, LANDSCAPE, null);
    expect(s.routes!.day).toBe(DAY + 5);
    expect(s.walkLayoutKey).toBe(walkKeyOf(s, DAY + 5));
  }, 30_000);

  it('změna mapy v půli měsíce – dopočet po kouscích (i s hranicí kousku na 1. dni) dá týž stav', () => {
    const start = advanceVillage(withField(), DAY + 9, null, LANDSCAPE);
    const house = start.dwellings[0]!;
    start.dwellings.push({ ...house, id: 998, position: { x: -30, z: -55, rotation: 0 } });
    const end = JULY + 6;
    const whole = advanceVillage(start, end, null, LANDSCAPE);
    // přepočet hned (Otázka 9) – den přepočtu nezávisí na hranici kousku
    expect(whole.routes!.day).toBeGreaterThan(DAY + 9);
    for (const stops of [[JULY - 1, JULY], [JULY], [DAY + 20, JULY + 1], [JULY - 1, JULY + 2]]) {
      let s = start;
      for (const day of [...stops, end]) s = advanceVillage(s, day, null, LANDSCAPE);
      expect(s.routes, `kousky do ${stops.join(', ')}`).toEqual(whole.routes);
      expect(s.walkLayoutKey).toBe(whole.walkLayoutKey);
      expect(s.parts).toEqual(whole.parts);
    }
  }, 120_000);

  it('pokácený strom se do mapy tras promítne až 1. 11.', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const august = dayIndexOf({ year: 600, month: 8, day: 10 });
    const november = dayIndexOf({ year: 600, month: 11, day: 1 });
    expect(routeTreesDay(august)).toBe(dayIndexOf({ year: 599, month: 11, day: 1 }));
    expect(routeTreesDay(november)).toBe(november);
    const key = routeMapKey(s, august);
    s.felledTrees = [...(s.felledTrees ?? []), { id: 4242, day: august }];
    expect(routeMapKey(s, august + 1)).toBe(key);
    expect(routeMapKey(s, november - 1)).toBe(key);
    expect(routeMapKey(s, november)).not.toBe(key);
  }, 30_000);

  it('narození a stáří spojení otisk nemění – nic se nepřepočítá, ani 1. dne v měsíci', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const routes = s.routes!;
    s.people.push({ id: 77, bornDay: DAY + 3, dwellingId: 1 });
    // mladé spojení (váhy podle stáří obydlí) – mapa tras ani místa se nemění
    s.dwellings[0]!.builtDay = DAY;
    refreshWalkDistances(s, DAY + 4, LANDSCAPE, null);
    expect(s.routes).toBe(routes);
    refreshWalkDistances(s, JULY, LANDSCAPE, null);
    expect(s.routes!.day).toBe(routes.day);
    expect(s.routes!.key).toBe(routes.key);
  }, 30_000);

  // Martin 31. 10. 2026 (trasy ke kácení, na paseku a na louku jen ze stálé sítě pěšin): „ano“
  it('práce dne nic nepřepočítá ani 1. dne v měsíci', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const routes = s.routes!;
    const repair = {
      activity: 'build',
      target: { kind: 'dwelling', id: 1 },
      manDays: 2,
    } as unknown as LaborShare;
    const mow = {
      activity: 'mow',
      target: { kind: 'meadow', cells: [{ x: 1, y: 3 }] },
      manDays: 2,
    } as unknown as LaborShare;
    s.labor = { ...s.labor!, shares: [...s.labor!.shares, repair, mow] };
    refreshWalkDistances(s, DAY + 4, LANDSCAPE, null);
    expect(s.routes).toBe(routes);
    refreshWalkDistances(s, JULY, LANDSCAPE, null);
    expect(s.routes!.day).toBe(routes.day);
  }, 30_000);

  // Martin 9. 11. 2026 (paths.md – Obilné jámy a vzdálenosti chůze): jáma mapu tras nemění
  it('nová obilná jáma otisk mapy nemění – nic se nepřepočítá', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const key = routeMapKey(s, DAY + 3);
    const routes = s.routes!;
    s.storesKg = 4000;
    s.grainPits = [
      {
        id: 7,
        x: -50,
        z: -30,
        capacityKg: 1500,
        grainKg: 1500,
        state: 'open',
        dugDay: DAY,
        filledDay: DAY + 1,
      },
    ];
    expect(routeMapKey(s, DAY + 3)).toBe(key);
    refreshWalkDistances(s, DAY + 4, LANDSCAPE, null);
    refreshWalkDistances(s, JULY, LANDSCAPE, null);
    expect(s.routes!.day).toBe(routes.day);
    expect(s.routes!.key).toBe(routes.key);
  }, 30_000);

  // Martin 31. 10. 2026: „Ta věc (dům, ohrada, hřbitov) se prostě postaví a dál se s ní nic
  // neděje, pokud nespadne“ – obsazenost trasy nehledá, jen převáží
  it('nastěhování a vystěhování nic nepřepočítá – jen otisk obsazenosti', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const first = s.dwellings[0]!;
    s.dwellings.push({
      ...first,
      id: 99,
      position: { ...first.position, x: first.position.x + 14 },
    });
    delete s.dwellings[1]!.plot;
    // nové obydlí do mapy hned
    refreshWalkDistances(s, DAY + 4, LANDSCAPE, null);
    const routes = s.routes!;
    const walks = s.parts.map((p) => p.walkDistanceM);
    // nastěhování v půli měsíce: stejný otisk, jen obsazenost
    s.people[0]!.dwellingId = 99;
    s.people[1]!.dwellingId = 99;
    refreshWalkDistances(s, DAY + 5, LANDSCAPE, null);
    expect(s.walkLayoutKey).toBe(routes.key);
    expect(s.routes!.day).toBe(routes.day);
    expect(s.routes!.placesKey).not.toBe(routes.placesKey);
    // vzdálenosti chůze se měří z nejbližšího obydlí (i prázdného) – nemění se
    expect(s.parts.map((p) => p.walkDistanceM)).toEqual(walks);
    s.people[0]!.dwellingId = 1;
    s.people[1]!.dwellingId = 1;
    refreshWalkDistances(s, DAY + 6, LANDSCAPE, null);
    expect(s.routes!.day).toBe(routes.day);
    expect(s.routes!.placesKey).toBe(routes.placesKey);
  }, 30_000);

  it('průběh zemních prací klíč mapy nemění, hotový úsek ano', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    s.roads = {
      nextId: 2,
      roads: [],
      trees: [],
      labor: { from: 0, days: 0, shares: [] },
      earthworks: [
        {
          id: 1,
          profile: [
            { x: 100, z: 300, y: 0 },
            { x: 100, z: 0, y: 0 },
          ],
          pieces: [{ toM: 300, manDays: 10, builtDay: null }],
          startedDay: DAY,
          constructionId: 7,
        },
      ],
    };
    const key = routeMapKey(s, DAY + 3);
    s.roads.earthworks![0]!.pieces[0]!.manDays = 80;
    expect(routeMapKey(s, DAY + 3)).toBe(key);
    s.roads.earthworks![0]!.pieces[0]!.builtDay = DAY + 3;
    expect(routeMapKey(s, DAY + 3)).not.toBe(key);
  }, 30_000);

  it('ves uložená před stálými trasami: otisk stadií zmizí, trasy se přepočítají jednou', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const old = { ...s, walkStages: '0123456789abcdef', walkLayoutKey: 'stary' } as VillageState;
    const loaded = withoutWalkStages(old);
    expect('walkStages' in loaded).toBe(false);
    expect(withoutWalkStages(loaded)).toBe(loaded);
    refreshWalkDistances(loaded, DAY + 4, LANDSCAPE, null);
    expect(loaded.routes!.day).toBe(DAY + 4);
    const again = loaded.routes;
    refreshWalkDistances(loaded, DAY + 5, LANDSCAPE, null);
    expect(loaded.routes).toBe(again);
  }, 30_000);
});

// Jeden otisk pro trasy i vzdálenosti (plán cest ke stavbám, Úloha 11 – návrh Clauda): vzdálenosti
// po síti cest závisejí na témž co mapa tras a místa bez stavění
describe('jeden otisk pro trasy i vzdálenosti (walkKeyOf)', () => {
  /** Značka ve vzdálenosti dílu – přepočet vzdáleností by ji přepsal. */
  const MARK = 12345;

  // Martin 9. 11. 2026: „Ano, vynech je“ – zarostlý díl jako stadium u mapy tras
  it('zarostlý díl otisk nemění – vzdálenosti zůstanou', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const key = s.walkLayoutKey;
    const [grown, other] = s.parts.filter((p) => p.cell && p.walkDistanceM !== undefined);
    grown!.state = 'fallow';
    grown!.fallowSinceDay = DAY - 50 * YEAR;
    grown!.overgrowthYears = 50;
    expect(['shrubs', 'young-forest']).toContain(partStage(grown!, DAY + 4));
    other!.walkDistanceM = MARK;
    refreshWalkDistances(s, DAY + 4, LANDSCAPE, null);
    refreshWalkDistances(s, JULY, LANDSCAPE, null);
    expect(s.walkLayoutKey).toBe(key);
    expect(other!.walkDistanceM).toBe(MARK);
  }, 30_000);

  it('jiný otisk přepočítá vzdálenosti', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const part = s.parts.find((p) => p.cell && p.walkDistanceM !== undefined)!;
    const real = part.walkDistanceM;
    part.walkDistanceM = MARK;
    s.walkLayoutKey = 'jiny';
    refreshWalkDistances(s, DAY + 4, LANDSCAPE, null);
    expect(s.routes!.day).toBe(DAY + 4);
    expect(s.walkLayoutKey).toBe(walkKeyOf(s, DAY + 4));
    expect(part.walkDistanceM).toBe(real);
    // místo pro vodu se posune – otisk jiný, voda znovu
    const water = s.places!.find((p) => p.kind === 'water')!;
    const before = s.dwellings[0]!.waterWalkM;
    water.x += 30;
    refreshWalkDistances(s, DAY + 5, LANDSCAPE, null);
    expect(s.routes!.day).toBe(DAY + 5);
    expect(s.dwellings[0]!.waterWalkM).not.toBe(before);
  }, 30_000);
});

// Plán cest ke stavbám, Úloha 13 – trasy domácností pryč (building-paths.md, pravidlo 7)
describe('převod walk-network', () => {
  it('převod walk-network je idempotentní – návštěvy z uložených tras, trasy a starý otisk pryč', () => {
    const s = advanceVillage(withField(), DAY + 3, null, LANDSCAPE);
    const routes = { day: DAY, key: 'k', placesKey: 'p' };
    const list = [
      { from: 'd:1', to: 'idol:7', purpose: 'visit', trips: 50, visit: 'idol:7' },
      { from: 'd:2', to: 'idol:7', purpose: 'visit', trips: 25, visit: 'idol:7' },
      { from: 'd:1', to: 'cemetery:2', purpose: 'visit', trips: 0, visit: 'cemetery:2' },
      { from: 'd:1', to: 'water', purpose: 'water', trips: 300 },
    ];
    const old = { ...s, routes: { ...routes, list }, walkDistanceKey: 'stary' } as VillageState;
    const next = withoutStoredRoutes(old);
    expect(next.routes).toEqual({
      ...routes,
      visits: [
        ['cemetery:2', 0],
        ['idol:7', 75],
      ],
    });
    expect('walkDistanceKey' in next).toBe(false);
    // vstup beze změny, podruhé týž objekt
    expect((old.routes as { list?: unknown }).list).toBe(list);
    expect(withoutStoredRoutes(next)).toBe(next);
    // ves bez tras domácností – týž objekt
    expect(withoutStoredRoutes(s)).toBe(s);
    // první přepočet (jiná verze tras v otisku) spočítá návštěvy ze sítě
    next.walkLayoutKey = 'stary';
    refreshWalkDistances(next, DAY + 4, LANDSCAPE, null);
    expect(next.routes!.day).toBe(DAY + 4);
    expect(next.routes!.visits).toBeUndefined();
  }, 30_000);
});
