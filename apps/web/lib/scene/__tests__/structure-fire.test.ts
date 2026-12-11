import { describe, expect, it } from 'vitest';
import { penFacing, penLayout } from '../pen-layout';
import {
  MAX_STRUCTURE_FIRES,
  structureFireKey,
  structureFireKind,
  structureFireState,
  structureFires,
} from '../structure-fire';

// Hořící ohrada ve scéně (plán 2026-12-10-wooden-fire – Úloha 8): plameny na přístřešku a po plotu
// od zapálení útokem do dne doručení (pak ohrada ze stavu vsi zmizí a oheň s ní).

const square = { x: 37.5, z: -22.5, size: 15 };
const layout = penLayout(square, penFacing(square, { x: 0, z: 0 }));

describe('plameny na hořící ohradě', () => {
  it('bez hořících ohrad nic; hořící má oheň na přístřešku a po plotu, v rámci čtverce', () => {
    expect(structureFires([])).toEqual([]);
    const fires = structureFires([{ id: 5, layout, day: 900 }]);
    expect(fires.length).toBeGreaterThan(1);
    expect(new Set(fires.map((f) => f.square))).toEqual(new Set(['pen:5']));
    for (const f of fires) {
      expect(f.burn.burnedDay).toBe(900);
      expect(Math.abs(f.x - square.x)).toBeLessThanOrEqual(square.size / 2 + 0.5);
      expect(Math.abs(f.z - square.z)).toBeLessThanOrEqual(square.size / 2 + 0.5);
    }
    // jeden oheň přímo na přístřešku, výš než na plotu
    const shelter = fires.find((f) => f.x === layout.shelter.x && f.z === layout.shelter.z);
    expect(shelter).toBeDefined();
    expect(shelter!.lift).toBeGreaterThan(Math.min(...fires.map((f) => f.lift ?? 0)));
  });

  it('semínka se liší mezi ohněmi i ohradami; počet je omezený', () => {
    const many = Array.from({ length: 10 }, (_, id) => ({ id, layout, day: 900 }));
    const fires = structureFires(many);
    expect(fires.length).toBeLessThanOrEqual(MAX_STRUCTURE_FIRES);
    expect(new Set(fires.map((f) => f.seed)).size).toBe(fires.length);
  });

  it('klíč se mění jen se zapálením a polohou, ne s jiným', () => {
    const one = [{ id: 5, layout, day: 900 }];
    expect(structureFireKey([])).toBe('');
    expect(structureFireKey(one)).toBe(structureFireKey([{ id: 5, layout, day: 900 }]));
    expect(structureFireKey(one)).not.toBe(structureFireKey([{ id: 5, layout, day: 901 }]));
    expect(structureFireKey(one)).not.toBe(structureFireKey([{ id: 6, layout, day: 900 }]));
  });

  it('hoří naplno od dne zapálení, před ním ne', () => {
    expect(structureFireState(900, 899.9).fire).toBe(0);
    expect(structureFireState(900, 900.2).fire).toBe(1);
    expect(structureFireState(900, 901.5).fire).toBe(1);
    const kind = structureFireKind();
    expect(kind.name).toBe('structure-fire');
    expect(kind.capacity).toBeGreaterThan(0);
  });
});
