import { describe, expect, it } from 'vitest';
import type { ChronicleEvent } from '@bohemia/game';
import { chronicleText } from '../village-view-chronicle';

// Kronika útoku na kostel (groups.md – řádky 34 a 55–56; plán 2026-12-10-church-attack – Úloha 10):
// ves napadeného kostela zapíše vyplenění a zapálení, nájezd vypíše i víno a svíčky v kořisti.

describe('kronika – útok na kostel', () => {
  it('vyplenění a zapálení kostela', () => {
    const plundered: ChronicleEvent = {
      day: 3,
      kind: 'church-plundered',
      churchId: 50,
      waxKg: 2,
      wineL: 10,
    };
    expect(chronicleText(plundered, 'Ves')).toBe('Nepřítel vyplenil kostel.');
    const burned: ChronicleEvent = { day: 4, kind: 'church-burned', churchId: 50, lostWineL: 3 };
    expect(chronicleText(burned, 'Ves')).toBe('Nepřítel zapálil kostel.');
    expect(chronicleText({ day: 4, kind: 'church-burned', churchId: 50 }, 'Ves')).toBe(
      'Nepřítel zapálil kostel.',
    );
  });

  it('nová střecha vyhořelého kostela (Úloha 13) – ne „dostavěný“', () => {
    const roof: ChronicleEvent = {
      day: 90,
      kind: 'construction-finished',
      constructionKind: 'church',
      dwellingId: null,
      fieldId: null,
      churchRoof: true,
    };
    expect(chronicleText(roof, 'Ves')).toBe('Kostel má novou střechu.');
    const { churchRoof: _r, ...built } = roof;
    void _r;
    expect(chronicleText(built, 'Ves')).toBe('Kostel je dostavěný.');
  });

  it('nájezd s kořistí z kostela – víno a vosk ze svíček ve výčtu', () => {
    const raid: ChronicleEvent = {
      day: 3,
      kind: 'raid',
      leader: 'Bořivoj',
      from: 'Lhota',
      target: 'Kněžice',
      declared: true,
      fallen: 0,
      wounded: 0,
      led: 0,
      loot: {
        grainKg: 0,
        legumesKg: 0,
        meatKg: 0,
        cheeseKg: 0,
        wineL: 10.4,
        waxKg: 2,
        livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
      },
    };
    expect(chronicleText(raid, 'Ves')).toBe(
      'Nájezd Bořivoje ze vsi Lhota na ves Kněžice: vzato 10 l vína a 2 kg vosku.',
    );
  });
});

describe('kronika – kamenný dvorec (manor.md – Druhy dvorce)', () => {
  it('přestavba na kámen a nová střecha shořelého dvorce', () => {
    const done: ChronicleEvent = {
      day: 90,
      kind: 'construction-finished',
      constructionKind: 'stone-manor',
      dwellingId: 5,
      fieldId: null,
    };
    expect(chronicleText(done, 'Ves')).toBe('Dvorec je kamenný.');
    expect(chronicleText({ ...done, churchRoof: true }, 'Ves')).toBe('Dvorec má novou střechu.');
  });
});
