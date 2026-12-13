// Kronika nastěhování (village-conquest.md – Odzbrojit a nastěhovat se).
import { describe, expect, it } from 'vitest';
import type { ChronicleEvent } from '@bohemia/game';
import { chronicleText } from '../village-view-chronicle';

const textOf = (event: ChronicleEvent): string => chronicleText(event, 'Vlkov');

describe('kronika nastěhování', () => {
  it('v téže vsi, do jiné vsi, z jiné vsi, bez jména', () => {
    expect(textOf({ day: 1, kind: 'moved-in', people: 3, name: 'Bořivoj' })).toBe(
      'Bořivoj se s rodinou přestěhoval do jiného domu.',
    );
    expect(textOf({ day: 1, kind: 'moved-in', people: 1, name: 'Dobrava', female: true })).toBe(
      'Dobrava se přestěhovala do jiného domu.',
    );
    expect(
      textOf({ day: 1, kind: 'moved-in', people: 4, name: 'Bořivoj', toVillage: 'Brod' }),
    ).toBe('Bořivoj odešel s rodinou do vsi Brod.');
    expect(
      textOf({ day: 1, kind: 'moved-in', people: 4, name: 'Bořivoj', fromVillage: 'Lhota' }),
    ).toBe('Ze vsi Lhota přišel Bořivoj s rodinou.');
    expect(textOf({ day: 1, kind: 'moved-in', people: 2 })).toBe(
      'Domácnost se přestěhovala do jiného domu.',
    );
  });
});
