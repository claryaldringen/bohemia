import { churchDoor, defaultChurchDims, wallThickness, churchParts } from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import type { SceneChurch } from '../../church-view';
import {
  CHURCH_FIRE_STAGE,
  burnedChurchMesh,
  churchFireKey,
  churchFireState,
  churchFires,
  churchRoofLift,
  churchWalls,
  ladderAgainstWall,
} from '../church-fire';
import { churchMeshData } from '../church-mesh';
import { houseFireState } from '../smoke-schedule';

// Kostel v útoku ve scéně (plán 2026-12-10-church-attack – Úloha 12): plameny na střeše od zapálení
// výpravou do `church-fire`, v den zřícení dohořívá mezi zdmi, vyhořelý kostel bez střechy, žebřík
// u zdi nejblíž nosiči.

const flat = (): number => 0;

function church(over: Partial<SceneChurch> = {}): SceneChurch {
  return {
    id: 3,
    type: 'chancel',
    dims: defaultChurchDims('chancel'),
    position: { x: 100, z: 50, rotation: 0 },
    progress: { foundation: 1, walls: 1, roof: 1, decor: 1 },
    decorated: true,
    built: true,
    priest: false,
    graves: 0,
    ...over,
  };
}

describe('plameny na kostele', () => {
  it('jen u zapáleného kostela: střecha hoří ode dne zapálení, ve výšce střechy', () => {
    expect(churchFires([church()], flat)).toEqual([]);
    const fires = churchFires([church(), church({ id: 4, roofFire: 900 })], flat);
    expect(fires.length).toBeGreaterThan(0);
    expect(new Set(fires.map((f) => f.square))).toEqual(new Set(['church:4']));
    for (const f of fires) {
      expect(f.order).toBe(CHURCH_FIRE_STAGE.roof);
      expect(f.burn.burnedDay).toBe(900);
      // nad korunou zdi lodi (7 m + sokl)
      expect(f.lift).toBeGreaterThan(7);
      // podél lodi kolem středu kostela
      expect(Math.hypot(f.x - 100, f.z - 50)).toBeLessThan(8);
    }
  });

  it('vyhořelý kostel dohořívá v den zřícení mezi zdmi – níž než střecha; bez dne nic', () => {
    expect(churchFires([church({ roofBurned: true })], flat)).toEqual([]);
    const ruin = churchFires([church({ roofBurned: true, roofBurnedDay: 901 })], flat);
    expect(ruin.length).toBeGreaterThan(0);
    for (const f of ruin) {
      expect(f.order).toBe(CHURCH_FIRE_STAGE.ruin);
      expect(f.burn.burnedDay).toBe(901);
      expect(f.lift).toBeLessThan(7);
    }
    // vyhořelý kostel už střechou nehoří, ani když výprava ještě hlásí zapálení
    const both = churchFires(
      [church({ roofBurned: true, roofBurnedDay: 901, roofFire: 900 })],
      flat,
    );
    expect(both.every((f) => f.order === CHURCH_FIRE_STAGE.ruin)).toBe(true);
    // staveniště nehoří
    expect(churchFires([church({ built: false, roofFire: 900 })], flat)).toEqual([]);
  });

  it('pata kostela na svahu – plameny ve výšce střechy nad nejvyšším místem půdorysu', () => {
    const slope = (x: number): number => (x - 100) * 0.1;
    const fires = churchFires([church({ roofFire: 900 })], slope);
    const top = Math.max(...fires.map((f) => f.lift! + slope(f.x)));
    const flatTop = Math.max(...churchFires([church({ roofFire: 900 })], flat).map((f) => f.lift!));
    // pata o půl délky lodi výš (≈ 0,4–0,6 m) než střed
    expect(top - flatTop).toBeGreaterThan(0.3);
  });

  it('rozvrh: střecha hoří od zapálení do church-fire, den zřícení jako požár domu', () => {
    expect(churchFireState(CHURCH_FIRE_STAGE.roof, 900, 899.9).fire).toBe(0);
    expect(churchFireState(CHURCH_FIRE_STAGE.roof, 900, 900.7).fire).toBe(1);
    expect(churchFireState(CHURCH_FIRE_STAGE.roof, 900, 901.3).fire).toBe(1);
    for (const t of [900.3, 900.7, 900.95, 901.2]) {
      expect(churchFireState(CHURCH_FIRE_STAGE.ruin, 900, t)).toEqual(houseFireState(900, t, 0));
    }
  });

  it('klíč ohňů se mění jen se zapálením a zřícením (scéna kreslí jen při změně)', () => {
    const lit = church({ roofFire: 900 });
    expect(churchFireKey([church()])).toBe('');
    expect(churchFireKey([lit])).toBe(churchFireKey([{ ...lit, graves: 4, priest: true }]));
    expect(churchFireKey([lit])).not.toBe(churchFireKey([church({ roofFire: 901 })]));
    expect(churchFireKey([lit])).not.toBe(
      churchFireKey([church({ roofBurned: true, roofBurnedDay: 901 })]),
    );
  });
});

describe('vyhořelý kostel', () => {
  it('bez střechy, zdi i štíty stojí a nahoře jsou ohořelé', () => {
    const parts = churchParts('chancel', defaultChurchDims('chancel'));
    const whole = churchMeshData(
      parts,
      { foundation: 1, walls: 1, roof: 1, decor: 1 },
      wallThickness,
    );
    const burned = burnedChurchMesh(whole);
    expect(burned.roofs.indices).toEqual([]);
    expect(burned.walls.positions).toEqual(whole.walls.positions);
    expect(burned.openings).toBe(whole.openings);
    // nejvyšší vrchol (štít) je tmavší než nejnižší (pata) a oba tmavší než před požárem
    const ys = whole.walls.positions.filter((_, i) => i % 3 === 1);
    const hi = ys.indexOf(Math.max(...ys));
    const lo = ys.indexOf(Math.min(...ys));
    const red = (a: { colors: number[] }, i: number): number => a.colors[i * 4]!;
    expect(red(burned.walls, hi)).toBeLessThan(red(burned.walls, lo));
    expect(red(burned.walls, lo)).toBeLessThan(red(whole.walls, lo));
    // průhlednost beze změny
    expect(burned.walls.colors[hi * 4 + 3]).toBe(whole.walls.colors[hi * 4 + 3]);
  });
});

describe('žebřík u zdi a střecha pro šípy', () => {
  it('žebřík se opře o zeď nejblíž nosiči – pata venku, vrchol na koruně zdi', () => {
    const c = church();
    const walls = churchWalls(c);
    const door = churchDoor(c.type, c.dims, c.position);
    const carrier = { x: door.x + door.outX * 2, z: door.z + door.outZ * 2 + 1 };
    const l = ladderAgainstWall(walls, carrier, flat)!;
    // vrchol na západní zdi u dveří (nejblíž nosiči)
    expect(Math.hypot(l.top.x - door.x, l.top.z - door.z)).toBeLessThan(1.5);
    // pata venku, mezi zdí a nosičem
    expect(Math.hypot(l.foot.x - carrier.x, l.foot.z - carrier.z)).toBeLessThan(
      Math.hypot(l.top.x - carrier.x, l.top.z - carrier.z),
    );
    // vrchol ve výšce koruny lodi nad patou žebříku
    expect(l.rise).toBeCloseTo(walls[0]!.top, 5);
    // nosič na druhé straně – žebřík u jiné zdi
    const east = ladderAgainstWall(walls, { x: 130, z: 50 }, flat)!;
    expect(east.top.x).toBeGreaterThan(c.position.x);
  });

  it('střed střechy pro zápalné šípy je nad korunou lodi', () => {
    const c = church();
    const t = wallThickness(7);
    const lift = churchRoofLift(c, flat);
    expect(lift).toBeGreaterThan(7.3);
    expect(lift).toBeLessThan(7.3 + 2.5 + t + 0.5);
  });
});
