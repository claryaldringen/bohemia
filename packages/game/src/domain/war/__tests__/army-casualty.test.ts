import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { VillageState } from '../../village/types';
import { applyArmyCasualty } from '../raid-apply';
import { WAR } from '../rules-war';
import { SUMMER } from './war-fixtures';

/** Březí – domovská ves hlídky: dva muži (1, 2) hlídají, třetí (3) zůstal doma. */
const BREZI: VillageState = village(
  [1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
  undefined,
  { lastDay: SUMMER },
);

// Padlí a ranění hlídky ve vsi (patrols.md – Vojsko proti hlídce): `applyArmyCasualty` – smrt ve
// válce s nástupnictvím, raněný nepracuje `WAR.wounded.days`; doručení podruhé nic nezmění.

describe('vojsko proti hlídce', () => {
  it('padlý z hlídky zemře ve vsi (válka, nástupnictví), raněný 60 dní nepracuje', () => {
    const v = structuredClone(BREZI);
    const dead = applyArmyCasualty(v, SUMMER + 1, { personId: 1, outcome: 'dead' });
    expect(dead).toEqual([expect.objectContaining({ kind: 'death', cause: 'war' })]);
    expect(v.people.map((p) => p.id)).toEqual([2, 3]);
    expect(applyArmyCasualty(v, SUMMER + 1, { personId: 2, outcome: 'wounded' })).toEqual([]);
    expect(v.people.find((p) => p.id === 2)!.woundedUntil).toBe(SUMMER + 1 + WAR.wounded.days);
    // podruhé (doručení po pádu) nic
    expect(applyArmyCasualty(v, SUMMER + 1, { personId: 1, outcome: 'dead' })).toEqual([]);
  });
});
