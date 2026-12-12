import { describe, expect, it } from 'vitest';
import { horse, horseVillage } from '../../village/__tests__/horse-fixtures';
import { structureStands } from '../../village/disasters/structure-fire';
import type { Fortification, VillageState } from '../../village/types';
import type { AttackedStructureRef } from '../../village/types';
import { battleForts } from '../battle';
import { withinWalls } from '../wall-defense';
import { shutInWalls, structureRefusal, structureSpotOf } from '../structure-spots';
import { DAY, land, palisade } from './battle-fixtures';

// Kam skupina jde za dřevěnou stavbou a proč nejde (plán 2026-12-10-wooden-fire – Úloha 4;
// Rozhodnutí plánu 1, 3 a 8).

const FROM = { x: 0, z: -100 };

/** Ves s ohradou 90 uprostřed palisády (s bránou na jihu) a modlou 7 vedle ní. */
function villageWith(fort: Fortification): VillageState {
  const state = horseVillage([horse(1, 5)], 1);
  state.pens = [{ ...state.pens![0]!, x: 0, z: 0 }];
  state.fortifications = [fort];
  state.sacredBuildings = [
    { id: 7, kind: 'idol', position: { x: 5, z: 5, rotation: 0 }, builtDay: 1 },
  ];
  return state;
}

const forts = (fort: Fortification) => battleForts(land(), [fort]);

/** Úsek, který neobsahuje bránu – díl na východě. */
function eastSection(fort: Fortification): AttackedStructureRef {
  const bf = forts(fort)[0]!;
  const east = bf.shapes.reduce((best, s) => {
    const mx = s.line.x + (s.line.dx * s.line.length) / 2;
    const bx = best.line.x + (best.line.dx * best.line.length) / 2;
    return mx > bx ? s : best;
  });
  return { structure: 'section', fortificationId: fort.id, segment: east.index };
}

describe('structureSpotOf', () => {
  it('úsek s jednou branou je celý obvod – venku u dílu nejblíž vůdci, ne uvnitř obvodu', () => {
    const fort = palisade(true);
    const ref = eastSection(fort);
    const at = structureSpotOf(villageWith(fort), DAY, ref, FROM, forts(fort));
    expect(at).not.toBeNull();
    expect(withinWalls(forts(fort)[0]!, at!)).toBe(false);
    expect(at!.z).toBeLessThan(-25);
  });

  it('úsek bez brány – z dílů úseku vybere ten nejblíž vůdci', () => {
    const fort = palisade(false);
    const south = structureSpotOf(
      villageWith(fort),
      DAY,
      { structure: 'section', fortificationId: 1, segment: 0 },
      { x: 0, z: -100 },
      forts(fort),
    );
    const north = structureSpotOf(
      villageWith(fort),
      DAY,
      { structure: 'section', fortificationId: 1, segment: 0 },
      { x: 0, z: 100 },
      forts(fort),
    );
    expect(south!.z).toBeLessThan(0);
    expect(north!.z).toBeGreaterThan(0);
  });

  it('brána – před vraty na jihu', () => {
    const fort = palisade(true);
    const gate = fort.gates[0]!;
    const ref: AttackedStructureRef = {
      structure: 'gate',
      fortificationId: 1,
      segment: gate.segment,
    };
    const at = structureSpotOf(villageWith(fort), DAY, ref, FROM, forts(fort));
    expect(at!.z).toBeLessThan(-30);
    expect(Math.abs(at!.x)).toBeLessThan(5);
  });

  it('ohrada – přístřešek, modla – její poloha, zbořená stavba – null', () => {
    const fort = palisade(true);
    const state = villageWith(fort);
    expect(structureSpotOf(state, DAY, { structure: 'pen', id: 90 }, FROM, forts(fort))).toEqual({
      x: 0,
      z: 0,
    });
    expect(structureSpotOf(state, DAY, { structure: 'idol', id: 7 }, FROM, forts(fort))).toEqual({
      x: 5,
      z: 5,
    });
    expect(structureSpotOf(state, DAY, { structure: 'pen', id: 91 }, FROM, forts(fort))).toBeNull();
    expect(
      structureSpotOf(state, DAY, { structure: 'shrine', id: 7 }, FROM, forts(fort)),
    ).toBeNull();
  });

  it('prolomený úsek – null', () => {
    const fort = palisade(false);
    const broken: Fortification = {
      ...fort,
      segments: fort.segments.map((s) => ({ ...s, breachedDay: 1 })),
    };
    const ref: AttackedStructureRef = { structure: 'section', fortificationId: 1, segment: 0 };
    const state = villageWith(broken);
    expect(structureStands(state, DAY, ref)).toBe('breached');
    expect(structureSpotOf(state, DAY, ref, FROM, forts(broken))).toBeNull();
  });
});

describe('shutInWalls', () => {
  it('ohrada v celé hradbě je za hradbou, s průlomem nebo mimo ne', () => {
    const fort = palisade(false);
    expect(shutInWalls(forts(fort), DAY, { x: 0, z: 0 })).toBe(true);
    expect(shutInWalls(forts(fort), DAY, { x: 0, z: -100 })).toBe(false);
    const broken: Fortification = {
      ...fort,
      segments: fort.segments.map((s, i) => (i === 1 ? { ...s, breachedDay: 1 } : s)),
    };
    expect(shutInWalls(forts(broken), DAY, { x: 0, z: 0 })).toBe(false);
  });

  // Kdo zavírá bránu (fortifications.md, Martin 12. 12. 2026): brána se sama nezavře – otevřená
  // je otvor (dostupnost řeší mřížka), zavřená stěna
  it('otevřená brána je otvor, zavřená stěna', () => {
    const open = palisade(true);
    expect(shutInWalls(forts(open), DAY, { x: 0, z: 0 })).toBe(false);
    const closed: Fortification = {
      ...open,
      gates: open.gates.map((g) => ({ ...g, closed: 'player' as const })),
    };
    expect(shutInWalls(forts(closed), DAY, { x: 0, z: 0 })).toBe(true);
  });
});

describe('structureRefusal', () => {
  const base = { structure: 'section', stands: 'ok', reachable: true, shutIn: false } as const;
  it('důvody po větvích', () => {
    expect(structureRefusal(base)).toBeNull();
    expect(structureRefusal({ ...base, stands: 'breached' })).toBe('Úsek už je prolomený.');
    expect(structureRefusal({ ...base, structure: 'gate', stands: 'breached' })).toBe(
      'Brána už je prolomená.',
    );
    expect(structureRefusal({ ...base, stands: 'rampart' })).toBe('Val se prolomit nedá.');
    expect(structureRefusal({ ...base, stands: 'gone' })).toBe('Stavba nestojí.');
    expect(structureRefusal({ ...base, structure: 'pen', shutIn: true })).toBe(
      'Ohrada je za hradbou.',
    );
    expect(structureRefusal({ ...base, reachable: false })).toBe('Ke stavbě se nedá dojít.');
  });
});
