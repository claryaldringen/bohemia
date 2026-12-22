// Úzké mezery mezi srázy (fortifications.md – Opevnění opřené o terén, Úzké mezery; Martin
// 22. 12. 2026): buňka, která je jediným spojením mezi dvěma srázy, je v terénu pochodu sráz.
import { describe, expect, it } from 'vitest';
import type { MarchGeometry } from '../march-grid';
import {
  BASE_AXIS,
  BASE_FORD,
  BASE_GAP,
  BASE_STEEP,
  BASE_TRAIL,
  BASE_WATER,
  closeSteepGaps,
} from '../march-terrain';

const CODES: Record<string, number> = {
  '.': 0,
  '#': BASE_STEEP,
  W: BASE_WATER,
  F: BASE_FORD,
  T: BASE_TRAIL,
  A: BASE_AXIS,
  // osa stezky přes sráz – průchodná
  X: BASE_STEEP | BASE_AXIS,
};

/** Terén z obrázku a zavřené mezery jako obrázek (`G` = zavřená mezera). */
function closed(rows: readonly string[]): string[] {
  const width = rows[0]!.length;
  const geo: MarchGeometry = { width, height: rows.length, originX: 0, originZ: 0, cellM: 2.5 };
  const base = Uint8Array.from(rows.join(''), (ch) => CODES[ch]!);
  const before = Uint8Array.from(base);
  closeSteepGaps(geo, base);
  return rows.map((row, j) =>
    [...row]
      .map((ch, i) => {
        const b = base[j * width + i]!;
        if (b === before[j * width + i]) return ch;
        expect(b).toBe(BASE_STEEP | BASE_GAP);
        return 'G';
      })
      .join(''),
  );
}

describe('úzké mezery mezi srázy', () => {
  it('mezera přes hranu – jedna buňka mezi srázy se zavře', () => {
    expect(closed(['.....', '##.##', '.....'])).toEqual(['.....', '##G##', '.....']);
    expect(closed(['.#.', '.#.', '...', '.#.', '.#.'])).toEqual([
      '.#.',
      '.#.',
      '.G.',
      '.#.',
      '.#.',
    ]);
  });

  it('mezera přes roh – srázy naproti sobě šikmo', () => {
    expect(closed(['#..', '...', '..#'])).toEqual(['#..', '.G.', '..#']);
    expect(closed(['..#', '...', '#..'])).toEqual(['..#', '.G.', '#..']);
  });

  it('šikmá mezera – sráz na severu a na jihovýchodě', () => {
    // obě buňky mezi srázy jsou jediným spojením – zavřou se obě
    expect(closed(['.#...', '.#...', '.....', '..###', '.....'])).toEqual([
      '.#...',
      '.#...',
      '.GG..',
      '..###',
      '.....',
    ]);
  });

  it('průchod široký dvě buňky zůstane', () => {
    const rows = ['......', '##..##', '......'];
    expect(closed(rows)).toEqual(rows);
    const tall = ['.#.', '...', '...', '.#.'];
    expect(closed(tall)).toEqual(tall);
  });

  it('rokle široká jednu buňku se zavře celá, širší část zůstane (jeden průchod)', () => {
    // čtvrtá buňka je šikmá mezera v ústí; dál je rokle široká tři buňky
    expect(closed(['#####.', '......', '###...', '###...', '......'])).toEqual([
      '#####.',
      'GGGG..',
      '###...',
      '###...',
      '......',
    ]);
  });

  it('zužující se rokle se nezavře celá – nově zavřené buňky dál nezavírají', () => {
    // vlevo široká jednu buňku (zavře se i s ústím), vpravo dvě – ty zůstanou, i když po zavření
    // ústí vedou do slepé uličky
    expect(closed(['######', '......', '####..', '######'])).toEqual([
      '######',
      'GGGGG.',
      '####..',
      '######',
    ]);
  });

  it('kout srázu a slepý výklenek se nezavírají', () => {
    const corner = ['####', '#...', '#...'];
    expect(closed(corner)).toEqual(corner);
    const notch = ['###', '#.#', '...'];
    expect(closed(notch)).toEqual(notch);
  });

  it('pěšina, osa stezky a brod v mezeře zůstanou', () => {
    for (const ch of ['T', 'A', 'F']) {
      const rows = ['.....', `##${ch}##`, '.....'];
      expect(closed(rows)).toEqual(rows);
    }
  });

  it('voda sama mezeru nedělá – břeh pod srázem i šíje mezi vodami zůstanou', () => {
    const bank = ['.....', '##.WW', '.....'];
    expect(closed(bank)).toEqual(bank);
    const isthmus = ['.....', 'WW.WW', '.....'];
    expect(closed(isthmus)).toEqual(isthmus);
  });

  it('sráz pod osou stezky je průchodný – mezera vedle něj není', () => {
    const rows = ['.....', '##.X#', '.....'];
    expect(closed(rows)).toEqual(rows);
  });

  it('okraj mapy je volný – mezera u okraje se zavře', () => {
    expect(closed(['#.#'])).toEqual(['#G#']);
  });
});
