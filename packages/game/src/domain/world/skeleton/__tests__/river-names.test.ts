import { describe, expect, it, vi } from 'vitest';
import type { GridCell } from '../../../village/people/world-grid';
import {
  RIVER_NAME_EXCLUDED,
  RIVER_NAME_ROOTS,
  RIVER_NAME_SUFFIXES,
  riverNameCandidates,
  riverNameForm,
  riverNameAt,
  riverNames,
  riverWidthM,
  worldDrainage,
  worldMask,
} from '..';

// Jména řek (world-skeleton.md – Jména řek): jedno jméno na tok od pramene, na soutoku pokračuje
// jméno většího toku, v jednom světě se neopakují, deterministicky ze seedu světa a pramene.

const SEEDS = [20270101, 1, 2];

const STEPS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

const key = (c: GridCell): string => `${c.x},${c.y}`;

/** Políčka s řekou (povodí od `minUpstream`) v obdélníku masky. */
function riverCells(seed: number): GridCell[] {
  const drainage = worldDrainage(seed);
  const { minX, maxX, minY, maxY } = worldMask(seed).outer;
  const cells: GridCell[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (riverWidthM(drainage.upstream({ x, y })) !== null) cells.push({ x, y });
    }
  }
  return cells;
}

/** Přítoky s řekou v pořadí N, E, S, W. */
function inflows(seed: number, cell: GridCell): GridCell[] {
  const drainage = worldDrainage(seed);
  return STEPS.map(([dx, dy]) => ({ x: cell.x + dx, y: cell.y + dy })).filter((n) => {
    const target = drainage.drain(n);
    return (
      target !== null && key(target) === key(cell) && riverWidthM(drainage.upstream(n)) !== null
    );
  });
}

describe('riverNames', () => {
  it.each(SEEDS)('každé políčko s řekou má jméno, jiné žádné (seed %i)', (seed) => {
    const names = riverNames(seed);
    const cells = riverCells(seed);
    expect(cells.length).toBeGreaterThan(100);
    for (const cell of cells) expect(names.nameAt(cell)).not.toBeNull();
    const { minX, minY } = worldMask(seed).outer;
    expect(names.nameAt({ x: minX - 1, y: minY - 1 })).toBeNull();
    const dry = { x: minX, y: minY };
    if (riverWidthM(worldDrainage(seed).upstream(dry)) === null) {
      expect(names.nameAt(dry)).toBeNull();
    }
    expect(riverNameAt(seed, cells[0]!)).toBe(names.nameAt(cells[0]!));
  });

  it.each(SEEDS)('tok pokračuje jménem většího přítoku, menší končí (seed %i)', (seed) => {
    const names = riverNames(seed);
    const drainage = worldDrainage(seed);
    let confluences = 0;
    for (const cell of riverCells(seed)) {
      const ins = inflows(seed, cell);
      if (ins.length === 0) {
        expect(names.endingAt(cell)).toEqual([]);
        continue;
      }
      // hlavní přítok – největší povodí, remíza N, E, S, W
      let main = ins[0]!;
      for (const n of ins) if (drainage.upstream(n) > drainage.upstream(main)) main = n;
      expect(names.nameAt(cell)).toBe(names.nameAt(main));
      const others = ins.filter((n) => n !== main);
      const ending = others
        .sort((a, b) => drainage.upstream(b) - drainage.upstream(a))
        .map((n) => names.nameAt(n));
      expect(names.endingAt(cell)).toEqual(ending);
      for (const name of ending) expect(name).not.toBe(names.nameAt(cell));
      if (others.length > 0) confluences++;
    }
    expect(confluences).toBeGreaterThan(20);
  });

  it.each(SEEDS)(
    'tok = řetěz od pramene po soutok nebo výtok, jména se neopakují (seed %i)',
    (seed) => {
      const names = riverNames(seed);
      const drainage = worldDrainage(seed);
      const all = names.courses.map((c) => c.name);
      expect(new Set(all).size).toBe(all.length);
      // ≈ 170–190 pramenů na svět; dost jmen do zásoby
      expect(all.length).toBeGreaterThan(100);
      expect(riverNameCandidates().length).toBeGreaterThan(1.4 * all.length);
      let cells = 0;
      for (const course of names.courses) {
        expect(inflows(seed, course.cells[0]!)).toEqual([]);
        course.cells.forEach((cell, i) => {
          expect(names.nameAt(cell)).toBe(course.name);
          const next = course.cells[i + 1];
          if (next !== undefined) expect(drainage.drain(cell)).toEqual(next);
        });
        // za koncem toku buď řeka nepokračuje (výtok z kotliny), nebo nese jiné jméno (soutok)
        const after = drainage.drain(course.cells[course.cells.length - 1]!);
        const afterName = after === null ? null : names.nameAt(after);
        expect(afterName).not.toBe(course.name);
        cells += course.cells.length;
      }
      expect(cells).toBe(riverCells(seed).length);
    },
  );

  it('stejný seed → stejná jména i po novém načtení modulu; jiný seed jiná', async () => {
    const before = riverNames(SEEDS[0]!).courses.map((c) => [key(c.cells[0]!), c.name]);
    vi.resetModules();
    const fresh = await import('../river-names');
    const after = fresh.riverNames(SEEDS[0]!).courses.map((c) => [key(c.cells[0]!), c.name]);
    expect(after).toEqual(before);
    expect(riverNames(SEEDS[0]!)).toBe(riverNames(SEEDS[0]!));
    const other = riverNames(SEEDS[1]!).courses.map((c) => c.name);
    expect(other.slice(0, 10)).not.toEqual(before.slice(0, 10).map(([, name]) => name));
  });

  it('jména jsou z kořenů a přípon, vyřazená ne; skloňují se', () => {
    const candidates = riverNameCandidates();
    expect(new Set(candidates).size).toBe(candidates.length);
    for (const name of candidates) {
      expect(RIVER_NAME_EXCLUDED).not.toContain(name);
      expect(name[0]).toBe(name[0]!.toUpperCase());
      expect(/[aeá]$/.test(name)).toBe(true);
    }
    expect(RIVER_NAME_ROOTS.length * RIVER_NAME_SUFFIXES.length).toBeGreaterThanOrEqual(
      candidates.length,
    );
    for (const course of riverNames(SEEDS[0]!).courses) {
      expect(candidates).toContain(course.name);
    }
  });
});

describe('riverNameForm', () => {
  it('ženský rod na -a, -ice a přídavné jméno na -á', () => {
    expect(['nom', 'gen', 'acc', 'ins'].map((f) => riverNameForm('Brodava', f as never))).toEqual([
      'Brodava',
      'Brodavy',
      'Brodavu',
      'Brodavou',
    ]);
    expect(['nom', 'gen', 'acc', 'ins'].map((f) => riverNameForm('Lipice', f as never))).toEqual([
      'Lipice',
      'Lipice',
      'Lipici',
      'Lipicí',
    ]);
    expect(['nom', 'gen', 'acc', 'ins'].map((f) => riverNameForm('Lipná', f as never))).toEqual([
      'Lipná',
      'Lipné',
      'Lipnou',
      'Lipnou',
    ]);
    expect(riverNameForm('Dubka', 'gen')).toBe('Dubky');
  });
});
