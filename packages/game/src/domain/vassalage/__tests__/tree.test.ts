import { describe, expect, it } from 'vitest';
import {
  treeAbove,
  treeAround,
  treeBelow,
  vassalTree,
  wouldBeMutual,
  type VassalEdge,
} from '../tree';

const e = (lordHouseId: string, vassalHouseId: string): VassalEdge => ({
  lordHouseId,
  vassalHouseId,
});

describe('wouldBeMutual', () => {
  it('přímé vzájemné vazalství je zakázané', () => {
    expect(wouldBeMutual([e('A', 'B')], 'B', 'A')).toBe(true);
  });
  it('stejný směr a cizí rody nevadí', () => {
    expect(wouldBeMutual([e('A', 'B')], 'A', 'B')).toBe(false);
    expect(wouldBeMutual([e('A', 'B')], 'C', 'A')).toBe(false);
  });
  it('delší kruh přes víc rodů zakázaný není (Martin: „udělej to, jak říkáš“)', () => {
    expect(wouldBeMutual([e('A', 'B'), e('B', 'C')], 'C', 'A')).toBe(false);
  });
});

describe('treeBelow', () => {
  it('vazalové a jejich vazalové, každý jednou, od nejbližších', () => {
    const edges = [e('A', 'B'), e('A', 'C'), e('B', 'D'), e('C', 'D'), e('D', 'E')];
    expect(treeBelow(edges, 'A')).toEqual(['B', 'C', 'D', 'E']);
  });
  it('kruh A → B → C → A projde každý rod jednou', () => {
    const edges = [e('A', 'B'), e('B', 'C'), e('C', 'A')];
    expect(treeBelow(edges, 'A')).toEqual(['B', 'C', 'A']);
  });
  it('rod bez vazalů má prázdný strom', () => {
    expect(treeBelow([e('A', 'B')], 'B')).toEqual([]);
  });
});

describe('treeAround', () => {
  it('celá souvislá síť nahoru i dolů, každý jednou', () => {
    const edges = [e('A', 'B'), e('B', 'C'), e('X', 'Y')];
    expect(treeAround(edges, ['B'])).toEqual(['B', 'A', 'C']);
  });
  it('víc výchozích rodů a kruh', () => {
    const edges = [e('A', 'B'), e('B', 'C'), e('C', 'A'), e('X', 'Y')];
    expect(treeAround(edges, ['A', 'X', 'A']).sort()).toEqual(['A', 'B', 'C', 'X', 'Y']);
  });
  it('osamělý rod je sám', () => {
    expect(treeAround([], ['Q'])).toEqual(['Q']);
  });
});

describe('treeAbove', () => {
  it('páni a jejich páni, každý jednou, od nejbližších (zrcadlo treeBelow)', () => {
    const edges = [e('A', 'B'), e('A', 'C'), e('B', 'D'), e('C', 'D'), e('D', 'E')];
    expect(treeAbove(edges, 'E')).toEqual(['D', 'B', 'C', 'A']);
  });
  it('kruh A → B → C → A projde každý rod jednou', () => {
    const edges = [e('A', 'B'), e('B', 'C'), e('C', 'A')];
    expect(treeAbove(edges, 'A')).toEqual(['C', 'B', 'A']);
  });
  it('rod bez pána má prázdný strom', () => {
    expect(treeAbove([e('A', 'B')], 'A')).toEqual([]);
  });
});

describe('vassalTree', () => {
  const twoLords = [e('A', 'B'), e('A', 'C'), e('B', 'D'), e('C', 'D'), e('D', 'E')];

  it('dolů: rod pod dvěma pány dvakrát, podruhé jako opakovaný bez vazalů', () => {
    expect(vassalTree(twoLords, 'A', 'below')).toEqual([
      { houseId: 'B', depth: 1, parentHouseId: 'A' },
      { houseId: 'C', depth: 1, parentHouseId: 'A' },
      { houseId: 'D', depth: 2, parentHouseId: 'B' },
      { houseId: 'D', depth: 2, parentHouseId: 'C', repeat: true },
      { houseId: 'E', depth: 3, parentHouseId: 'D' },
    ]);
  });

  it('nahoru: rod nad dvěma vazaly dvakrát, podruhé jako opakovaný bez pánů', () => {
    expect(vassalTree(twoLords, 'E', 'above')).toEqual([
      { houseId: 'D', depth: 1, parentHouseId: 'E' },
      { houseId: 'B', depth: 2, parentHouseId: 'D' },
      { houseId: 'C', depth: 2, parentHouseId: 'D' },
      { houseId: 'A', depth: 3, parentHouseId: 'B' },
      { houseId: 'A', depth: 3, parentHouseId: 'C', repeat: true },
    ]);
  });

  it('kruh A → B → C → A se zastaví – kořen se vrátí jako opakovaný', () => {
    const ring = [e('A', 'B'), e('B', 'C'), e('C', 'A')];
    expect(vassalTree(ring, 'A', 'below')).toEqual([
      { houseId: 'B', depth: 1, parentHouseId: 'A' },
      { houseId: 'C', depth: 2, parentHouseId: 'B' },
      { houseId: 'A', depth: 3, parentHouseId: 'C', repeat: true },
    ]);
    expect(vassalTree(ring, 'A', 'above')).toEqual([
      { houseId: 'C', depth: 1, parentHouseId: 'A' },
      { houseId: 'B', depth: 2, parentHouseId: 'C' },
      { houseId: 'A', depth: 3, parentHouseId: 'B', repeat: true },
    ]);
  });

  it('bližší výskyt se rozvine, vzdálenější je opakovaný', () => {
    // D je přímý vazal A i vazal vazala B
    const edges = [e('A', 'B'), e('B', 'D'), e('A', 'D'), e('D', 'E')];
    expect(vassalTree(edges, 'A', 'below')).toEqual([
      { houseId: 'B', depth: 1, parentHouseId: 'A' },
      { houseId: 'D', depth: 1, parentHouseId: 'A' },
      { houseId: 'D', depth: 2, parentHouseId: 'B', repeat: true },
      { houseId: 'E', depth: 2, parentHouseId: 'D' },
    ]);
  });

  it('12 pater bez meze oběma směry', () => {
    const chain = Array.from({ length: 12 }, (_, i) => e(`H${i}`, `H${i + 1}`));
    const below = vassalTree(chain, 'H0', 'below');
    expect(below).toHaveLength(12);
    expect(below[11]).toEqual({ houseId: 'H12', depth: 12, parentHouseId: 'H11' });
    const above = vassalTree(chain, 'H12', 'above');
    expect(above).toHaveLength(12);
    expect(above[11]).toEqual({ houseId: 'H0', depth: 12, parentHouseId: 'H1' });
  });

  it('rod bez vazalů a bez pánů má prázdné stromy', () => {
    expect(vassalTree([e('A', 'B')], 'B', 'below')).toEqual([]);
    expect(vassalTree([e('A', 'B')], 'A', 'above')).toEqual([]);
  });
});
