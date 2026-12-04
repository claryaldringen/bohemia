import {
  OFFICIAL_WORLD,
  type DescriptionItem,
  type DescriptionPath,
  type DescriptionSection,
  type WorldDescription,
} from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import { worldDescriptionText } from '../world-description-text';

// Věty popisu světa (world-description.md – příklady návrhu a Rozhodnutí plánu 7–11).

const TODAY = 100;
type Place = DescriptionItem['place'];

function item(place: Place, days: number, extra: Partial<DescriptionItem> = {}): DescriptionItem {
  return { place, days, via: 'trail', source: 'travel', reportDay: TODAY, stale: false, ...extra };
}
const ves = (name: string, lord: string | null = 'Bořivoj', asleep = false): Place => ({
  kind: 'village',
  village: { id: name, name, asleep },
  lordName: lord,
});
const path = (
  items: DescriptionItem[],
  end: DescriptionPath['end'] = 'unknown',
  extra: Partial<DescriptionPath> = {},
): DescriptionPath => ({ via: 'trail', items, branches: [], end, ...extra });
const side = (
  s: 'N' | 'E' | 'S' | 'W',
  paths: DescriptionPath[],
  unknown = false,
): DescriptionSection => ({ heading: { kind: 'side', side: s }, paths, unknown });
const texts = (...sections: DescriptionSection[]): { heading: string; text: string }[] => {
  const description: WorldDescription = { today: TODAY, sections };
  return worldDescriptionText(description, OFFICIAL_WORLD).map((s) => ({ ...s }));
};
const one = (section: DescriptionSection): string => texts(section)[0]!.text;

describe('worldDescriptionText', () => {
  it('ves po stezce a brod za ní – příklad návrhu', () => {
    const result = texts(side('N', [path([item(ves('Hrušov'), 1), item({ kind: 'ford' }, 1)])]));
    expect(result[0]).toEqual({
      heading: 'Na sever:',
      text: 'Den cesty odtud po stezce leží ves Hrušov, vládne jí Bořivoj. Za ní stezka přechází řeku brodem. Dál jsme nebyli.',
    });
  });

  it('dny slovy do deseti, nad deset číslem', () => {
    const t = (days: number): string => one(side('E', [path([item(ves('Lhota'), days)])]));
    expect(t(2)).toContain('Dva dny cesty odtud po stezce je ves Lhota');
    expect(t(3)).toContain('Tři dny cesty odtud');
    expect(t(5)).toContain('Pět dní cesty odtud');
    expect(t(10)).toContain('Deset dní cesty odtud');
    expect(t(14)).toContain('14 dní cesty odtud');
  });

  it('úseky mají nadpisy stran a řeky', () => {
    const river = (way: 'up' | 'down'): DescriptionSection => ({
      heading: { kind: 'river', way },
      paths: [],
      unknown: true,
    });
    const headings = texts(
      side('N', []),
      side('E', []),
      side('S', []),
      side('W', []),
      river('up'),
      river('down'),
    ).map((s) => s.heading);
    expect(headings).toEqual([
      'Na sever:',
      'Na východ:',
      'Na jih:',
      'Na západ:',
      'Proti proudu řeky:',
      'Po proudu řeky:',
    ]);
  });

  it('neznámý úsek a úsek bez jmenovatelného', () => {
    expect(one(side('S', [], true))).toBe('Nikdo z nás tam nebyl.');
    expect(one(side('S', [], false))).toBe('Něco o těch místech víme, ale nic pozoruhodného.');
  });

  it('ráz krajiny krajem a konec „Dál jsme nebyli.“', () => {
    const gist: Place = { kind: 'gist', gist: { forest: 'dense', relief: 'hills' } };
    const land = path([item(gist, 1, { via: 'land' })], 'land', { via: 'land' });
    expect(one(side('S', [land]))).toBe('Lesy a kopce. Dál jsme nebyli.');
  });

  it('zastaralá zpráva nese rok, čerstvá ne', () => {
    const stale = item(ves('Lhota'), 2, { stale: true, reportDay: 0 });
    expect(one(side('N', [path([stale])]))).toContain('(roku 500)');
    expect(one(side('N', [path([item(ves('Lhota'), 2)])]))).not.toContain('roku');
  });

  it('zpráva kupců začíná „Kupci vyprávějí, že …“ jen jednou za sebou', () => {
    const m = { source: 'merchants' as const };
    const text = one(side('N', [path([item(ves('Hrušov'), 1, m), item({ kind: 'ford' }, 1, m)])]));
    expect(text).toContain('Kupci vyprávějí, že den cesty odtud po stezce leží ves Hrušov');
    expect(text.match(/Kupci vyprávějí/g)).toHaveLength(1);
  });

  it('opuštěná ves bez pána', () => {
    const text = one(side('W', [path([item(ves('Lhota', 'Bořivoj', true), 2)])]));
    expect(text).toContain('opuštěná ves Lhota');
    expect(text).not.toContain('vládne');
  });

  it('dvě vsi na jedné mapě', () => {
    const text = one(side('W', [path([item(ves('A'), 2), item(ves('B', null), 2)])]));
    expect(text).toContain('Stejně daleko je i ves B.');
  });

  it('průsmyk na hranici bez opakování konce', () => {
    const text = one(side('E', [path([item(ves('Lhota'), 1), item({ kind: 'gate' }, 2)], 'gate')]));
    expect(text).toContain('Za ní stezka vede k průsmyku na hranici – za ním jsou cizí země.');
    expect(text.match(/průsmyku/g)).toHaveLength(1);
    expect(one(side('E', [path([], 'gate')]))).toBe(
      'Stezka tu vede k průsmyku na hranici – za ním jsou cizí země.',
    );
  });

  it('rozcestí se větví', () => {
    const branches = [path([item(ves('A'), 3)]), path([], 'trail-end')];
    const text = one(side('N', [path([item({ kind: 'junction' }, 2)], 'junction', { branches })]));
    expect(text).toBe(
      'Dva dny cesty odtud se stezka dělí: po jedné větvi: tři dny cesty odtud po stezce je ves A, vládne jí Bořivoj. Dál jsme nebyli. Po druhé větvi: tam stezka končí.',
    );
  });

  it('řeka – odchod za hranici bez opakování, pramen u nás, soutok', () => {
    const river = (p: DescriptionPath, way: 'up' | 'down'): DescriptionSection => ({
      heading: { kind: 'river', way },
      paths: [p],
      unknown: false,
    });
    const r = (items: DescriptionItem[], end: DescriptionPath['end']): DescriptionPath => ({
      via: 'river',
      items,
      branches: [],
      end,
    });
    const rv = { via: 'river' as const };
    const down = texts(river(r([item({ kind: 'border' }, 3, rv)], 'border'), 'down'))[0]!.text;
    expect(down).toBe('Tři dny cesty odtud řeka odtéká za hranici světa.');
    expect(texts(river(r([], 'source'), 'up'))[0]!.text).toBe('Řeka pramení u nás.');
    const up = texts(river(r([item({ kind: 'confluence' }, 2, rv)], 'source'), 'up'))[0]!.text;
    expect(up).toBe('Dva dny cesty odtud se do řeky vlévá jiná řeka. Tam řeka pramení.');
  });

  it('žádná dlouhá pomlčka', () => {
    const text = one(side('E', [path([item({ kind: 'gate' }, 2)], 'gate')]));
    expect(text).not.toContain('—');
    expect(text).toContain('–');
  });
});
