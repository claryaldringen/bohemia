import { describe, expect, it } from 'vitest';
import { chronicleText } from '../village-view-chronicle';

// Kronika Obchodu skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade –
// Úloha 7): hostitel a domovská ves rodu.

const text = (sold: object, bought: object, coins: number): string =>
  chronicleText({ day: 100, kind: 'group-trade', sold, bought, coins }, 'Dub');

describe('kronika Obchodu skupiny', () => {
  it('hostitel: co skupina prodala a koupila a mince vsi', () => {
    expect(text({ meat: 10 }, { grain: 120 }, 5)).toBe(
      'Skupina obchodovala – prodala 10 kg masa, koupila 120 kg obilí; ves dostala 5 mincí.',
    );
    expect(text({}, { grain: 120 }, -3)).toBe(
      'Skupina obchodovala – koupila 120 kg obilí; ves zaplatila 3 mince.',
    );
  });

  it('zboží za zboží bez mincí', () => {
    expect(text({ meat: 10 }, { grain: 5 }, 0)).toBe(
      'Skupina obchodovala – prodala 10 kg masa, koupila 5 kg obilí.',
    );
  });

  it('domovská ves rodu: jen mince', () => {
    expect(text({}, {}, -5)).toBe('Rod platil za obchod skupiny 5 mincí.');
    expect(text({}, {}, 1)).toBe('Rod dostal za obchod skupiny 1 minci.');
  });
});
