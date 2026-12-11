import { describe, expect, it } from 'vitest';
import {
  checkDwellingPlacement,
  fieldPartsFromCells,
  orchardPartsFromCells,
  cemeteryPartsFromCells,
  vineyardPartsFromCells,
  type PlacementVillage,
} from '../placement';
import { VINEYARD } from '../../rules/rules-wine';
import { transferPrecision } from '../../../landscape';
import { vineyardGround } from '../vineyard-slope';
import type { Position, TileCell } from '../../types';
import { block, makeLandscape } from '../../__tests__/placement-fixtures';

const at = (x: number, z: number): Position => ({ x, z, rotation: 0 });
const EMPTY: PlacementVillage = { dwellings: [], constructions: [], parts: [] };
const HOME = [at(-45, -45)];
const cell = (x: number, y: number): TileCell => ({ x, y });

/** Políčko 15 m, rovina se spádem 10 % k (+x, +z), tedy ke slunci. */
const SUNNY = makeLandscape({ height: (x, y) => -((x + y) * 15 * 0.1) / Math.SQRT2 });
/** Stejná rovina se spádem k (−x), tedy od slunce. */
const SHADY = makeLandscape({ height: (x) => (x * 15 * 0.1) / 1 });

describe('vineyardPartsFromCells – barvy a svah', () => {
  it('svah ke slunci jde do sunCells, čtverec nese sunny', () => {
    const p = vineyardPartsFromCells(SUNNY, EMPTY, block(7, 7, 2, 1), HOME);
    expect(p.check.ok).toBe(true);
    expect(p.sunCells).toEqual(block(7, 7, 2, 1));
    expect(p.squares.every((s) => s.sunny)).toBe(true);
    expect(p.blockedCells).toEqual([]);
  });

  it('rovina je povolená bez sunCells', () => {
    const p = vineyardPartsFromCells(makeLandscape(), EMPTY, block(7, 7, 2, 1), HOME);
    expect(p.check.ok).toBe(true);
    expect(p.sunCells).toEqual([]);
    expect(p.squares.every((s) => !s.sunny)).toBe(true);
  });

  it('svah od slunce je povolený, ale žlutý', () => {
    const p = vineyardPartsFromCells(SHADY, EMPTY, [cell(7, 7)], HOME);
    expect(p.check.ok).toBe(true);
    expect(p.sunCells).toEqual([]);
  });

  it('neprůchodný svah je červený a vinice neprojde', () => {
    const steep = makeLandscape({ height: (x, y) => (x === 8 && y === 7 ? 40 : 0) });
    const p = vineyardPartsFromCells(steep, EMPTY, block(7, 7, 2, 1), HOME);
    expect(p.check).toMatchObject({ ok: false, reason: 'Vinice nejde na neprůchodný svah.' });
    expect(p.blockedCells.length).toBeGreaterThan(0);
  });

  it('cena výsadby je plantingPerHa na hektar', () => {
    const p = vineyardPartsFromCells(makeLandscape(), EMPTY, [cell(7, 7)], HOME);
    expect(p.plantingCost).toBeCloseTo(VINEYARD.plantingPerHa * (225 / 10000), 6);
  });

  it('nesouvislé čtverce odmítne, náhled zůstane', () => {
    const p = vineyardPartsFromCells(SUNNY, EMPTY, [cell(6, 7), cell(9, 7)], HOME);
    expect(p.check.reason).toBe('Čtverce vinice musí tvořit jeden celek – sousedit stranou.');
    expect(p.squares).toHaveLength(2);
  });
});

describe('vineyardPartsFromCells – co vinice nesmí a smí', () => {
  const land = makeLandscape();

  it('na pole smí, s výstrahou a takenLand', () => {
    const village: PlacementVillage = {
      ...EMPTY,
      parts: [{ id: 1, cell: cell(7, 7), fieldId: 1 }],
      fields: [{ id: 1 }],
    };
    const p = vineyardPartsFromCells(land, village, [cell(7, 7)], HOME);
    expect(p.check.ok).toBe(true);
    expect(p.takenLand.length).toBe(1);
    expect(p.check.warning).toBeTruthy();
  });

  it('přes sad, hřbitov, obydlí, jinou vinici ne', () => {
    const orchard: PlacementVillage = { ...EMPTY, orchards: [{ squares: [{ cell: cell(7, 7) }] }] };
    expect(vineyardPartsFromCells(land, orchard, [cell(7, 7)], HOME).check.reason).toBe(
      'Vinice se překrývá se sadem.',
    );
    const cem: PlacementVillage = { ...EMPTY, cemeteries: [{ squares: [{ cell: cell(7, 7) }] }] };
    expect(vineyardPartsFromCells(land, cem, [cell(7, 7)], HOME).check.reason).toBe(
      'Vinice se překrývá s hřbitovem.',
    );
    const vine: PlacementVillage = { ...EMPTY, vineyards: [{ squares: [{ cell: cell(7, 7) }] }] };
    const over = vineyardPartsFromCells(land, vine, [cell(7, 7)], HOME);
    expect(over.check.reason).toBe('Vinice se překrývá s jinou vinicí.');
    expect(over.blockedCells).toEqual([cell(7, 7)]);
    // obydlí uprostřed čtverce (7, 7) = svět (7,5…22,5) – střed políčka
    const dw: PlacementVillage = {
      ...EMPTY,
      dwellings: [{ type: 'zemnice', position: at(7.5, 7.5) }],
    };
    expect(vineyardPartsFromCells(land, dw, [cell(8, 8)], [at(7.5, 7.5)]).check.reason).toBe(
      'Vinice se překrývá s obydlím.',
    );
  });

  it('do vody ne', () => {
    const wet = makeLandscape({ surface: (x, y) => (x === 7 && y === 7 ? 'water' : 'meadow') });
    expect(vineyardPartsFromCells(wet, EMPTY, [cell(7, 7)], HOME).check.reason).toBe(
      'Vinice nesmí zasahovat do vody.',
    );
  });

  it('dál než 800 m od obydlí ne', () => {
    const big = makeLandscape({ size: 120 });
    const p = vineyardPartsFromCells(big, EMPTY, [cell(110, 60)], [at(-800, 0)]);
    expect(p.check.reason).toMatch(/^Vinice je dál než/);
  });

  it('natočená mřížka: čtverec má sunny podle svahu', () => {
    const grid = { x: 7.5, z: 7.5, rotation: Math.PI / 6 };
    const p = vineyardPartsFromCells(SUNNY, EMPTY, [cell(0, 0)], HOME, undefined, grid);
    expect(p.check.ok).toBe(true);
    expect(p.grid).toBeDefined();
    expect(p.squares).toHaveLength(1);
  });

  it('neplatná mřížka a čtverec mimo krajinu', () => {
    expect(vineyardPartsFromCells(land, EMPTY, [cell(-1, 0)], HOME).check.ok).toBe(false);
    expect(vineyardPartsFromCells(land, EMPTY, [], HOME).check.ok).toBe(false);
  });
});

describe('stavby přes vinici', () => {
  const land = makeLandscape();
  const village: PlacementVillage = {
    ...EMPTY,
    vineyards: [{ squares: [{ cell: cell(7, 7) }] }],
  };

  it('sad, pole a hřbitov přes vinici odmítnuty', () => {
    expect(orchardPartsFromCells(land, village, [cell(7, 7)], HOME).check.reason).toBe(
      'Sad se překrývá s vinicí.',
    );
    expect(fieldPartsFromCells(land, village, block(6, 7, 3, 1), HOME).check.reason).toBe(
      'Pole se překrývá s vinicí.',
    );
    expect(cemeteryPartsFromCells(land, village, [cell(7, 7)], HOME).check.reason).toBe(
      'Hřbitov se překrývá s vinicí.',
    );
  });

  it('ves bez vinic: náhledy sadu a pole beze změny oproti vsi s prázdným polem vinic', () => {
    const empty: PlacementVillage = { ...EMPTY, vineyards: [] };
    expect(orchardPartsFromCells(land, empty, block(6, 7, 2, 2), HOME)).toEqual(
      orchardPartsFromCells(land, EMPTY, block(6, 7, 2, 2), HOME),
    );
    expect(fieldPartsFromCells(land, empty, block(6, 7, 4, 4), HOME)).toEqual(
      fieldPartsFromCells(land, EMPTY, block(6, 7, 4, 4), HOME),
    );
  });

  it('obydlí smí do vinice jako do sadu', () => {
    const check = checkDwellingPlacement(land, village, 'zemnice', at(-7.5, -7.5));
    expect(check.ok).toBe(true);
  });
});

describe('vinice s přesností prohlížeče', () => {
  it('server (plné výšky) i prohlížeč (výšky na cm) obarví čtverec stejně – i těsně u meze', () => {
    let differs = 0;
    const { minSlope } = VINEYARD.sunSlope;
    for (let k = 0; k < 40; k++) {
      // spád ke slunci těsně kolem `minSlope` po dvacetinách promile, výšky mimo celé cm
      const slope = minSlope - 0.001 + k * 0.00005;
      const l = makeLandscape({ height: (x, y) => 0.003 - ((x + y) * 15 * slope) / Math.SQRT2 });
      const browser = transferPrecision(l);
      for (const cells of [[cell(7, 7)], block(5, 6, 3, 2)]) {
        const server = vineyardPartsFromCells(l, EMPTY, cells, HOME);
        const shown = vineyardPartsFromCells(browser, EMPTY, cells, HOME);
        expect(server.sunCells).toEqual(shown.sunCells);
        expect(server.squares).toEqual(shown.squares);
        expect(server.check).toEqual(shown.check);
      }
      // plné výšky by u některého spádu rozhodly jinak než výšky na cm – test má smysl
      if (
        vineyardGround(l, undefined, cell(7, 7)) !== vineyardGround(browser, undefined, cell(7, 7))
      ) {
        differs++;
      }
    }
    expect(differs).toBeGreaterThan(0);
  });
});
