import { describe, expect, it } from 'vitest';
import type { ChronicleEvent } from '@bohemia/game';
import { chronicleText } from '../village-view-chronicle';

// Kronika ročních Odvodů napřed mincemi (vassalage.md – Makrokomodity, Napřed mince).

const levy = (parts: Extract<ChronicleEvent, { kind: 'levy' }>['parts']): string =>
  chronicleText(
    { day: 100, kind: 'levy', lord: 'Bořivoj', vassal: 'Ctibor', years: 1, parts },
    'Dub',
  );

describe('kronika Odvodů', () => {
  it('bez mincí jako dosud', () => {
    expect(levy([{ good: 'grainKg', sent: 100, agreed: 150 }])).toBe(
      'Ctibor odvedl pánu Bořivoj: 100 z 150 kg obilí.',
    );
  });

  it('řádek zaplacený napřed mincemi: celé domluvené, v závorce mince a zboží; mince za zboží se neopakují', () => {
    expect(
      levy([
        { good: 'grainKg', sent: 30, agreed: 150, coins: 40, byCoins: 120 },
        { good: 'coins', sent: 40, agreed: 0 },
      ]),
    ).toBe('Ctibor odvedl pánu Bořivoj: 150 z 150 kg obilí (40 mincí a 30 kg obilí).');
  });

  it('celý řádek mincemi a domluvené mince zvlášť', () => {
    expect(
      levy([
        { good: 'grainKg', sent: 0, agreed: 150, coins: 2, byCoins: 150 },
        { good: 'coins', sent: 12, agreed: 10 },
      ]),
    ).toBe('Ctibor odvedl pánu Bořivoj: 150 z 150 kg obilí (2 mince), 10 z 10 mincí.');
  });
});
