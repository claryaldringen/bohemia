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

  it('„s rodinou“ jen s rodinou, chybějící jméno vsi není stěhování v téže vsi (Minor 7)', () => {
    expect(textOf({ day: 1, kind: 'moved-in', people: 3, name: 'Dobrava', female: true })).toBe(
      'Dobrava se s rodinou přestěhovala do jiného domu.',
    );
    expect(
      textOf({ day: 1, kind: 'moved-in', people: 1, name: 'Bořivoj', toVillage: 'Brod' }),
    ).toBe('Bořivoj odešel do vsi Brod.');
    expect(
      textOf({ day: 1, kind: 'moved-in', people: 1, name: 'Bořivoj', fromVillage: 'Lhota' }),
    ).toBe('Ze vsi Lhota přišel Bořivoj.');
    expect(
      textOf({ day: 1, kind: 'moved-in', people: 2, name: 'Bořivoj', otherVillage: 'left' }),
    ).toBe('Bořivoj odešel s rodinou do jiné vsi.');
    expect(
      textOf({ day: 1, kind: 'moved-in', people: 2, name: 'Bořivoj', otherVillage: 'came' }),
    ).toBe('Z jiné vsi přišel Bořivoj s rodinou.');
    expect(
      textOf({
        day: 1,
        kind: 'moved-in',
        people: 1,
        name: 'Dobrava',
        female: true,
        toVillage: 'Brod',
      }),
    ).toBe('Dobrava odešla do vsi Brod.');
    expect(textOf({ day: 1, kind: 'moved-in', people: 2, otherVillage: 'left' })).toBe(
      'Domácnost odešla do jiné vsi.',
    );
  });
});
