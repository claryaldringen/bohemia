import { describe, expect, it } from 'vitest';
import { chronicleText } from '../village-view-chronicle';

// Kronika odvozu a snědení zásob z budov (plán Dobývání budov, úloha 1).

describe('kronika – odvoz zásob z budov', () => {
  it('odvezené a snědené podle druhu budovy', () => {
    const e = {
      day: 1,
      kind: 'building-taken',
      building: { kind: 'dwelling', dwellingId: 5 },
      goods: { ironBars: 20 },
    } as const;
    expect(chronicleText({ ...e, what: 'workshop' }, 'Kněžice')).toBe(
      'Nepřítel odvezl zásoby z dílny.',
    );
    expect(chronicleText({ ...e, what: 'manor' }, 'Kněžice')).toBe(
      'Nepřítel odvezl zásoby z dvorce.',
    );
    expect(chronicleText({ ...e, what: 'dwelling', eaten: true }, 'Kněžice')).toBe(
      'Nepřítel snědl jídlo z domu.',
    );
    expect(
      chronicleText({ ...e, building: { kind: 'church', churchId: 1 }, what: 'church' }, 'Kněžice'),
    ).toBe('Nepřítel odvezl zásoby z kostela.');
  });
});
