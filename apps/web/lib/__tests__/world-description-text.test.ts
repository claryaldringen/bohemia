import {
  OFFICIAL_WORLD,
  type CellGist,
  type DescriptionItem,
  type DescriptionPath,
  type DescriptionSection,
  type HouseRelation,
  type WorldDescription,
} from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import { worldDescriptionText } from '../world-description-text';

// Věty popisu světa jako vyprávění (world-description.md – příklady návrhu a Rozhodnutí plánu 7–11).

const TODAY = 100_000;
type Place = DescriptionItem['place'];
type Side = 'N' | 'E' | 'S' | 'W';

function item(place: Place, days: number, extra: Partial<DescriptionItem> = {}): DescriptionItem {
  return { place, days, via: 'trail', source: 'travel', reportDay: TODAY, stale: false, ...extra };
}
const ves = (
  name: string,
  lord: string | null = 'Bořivoj',
  asleep = false,
  relation?: HouseRelation,
): Place => ({
  kind: 'village',
  village: { id: name, name, asleep },
  lordName: lord,
  ...(relation === undefined ? {} : { relation }),
});
const gist = (forest: CellGist['forest'], relief: CellGist['relief']): Place => ({
  kind: 'gist',
  gist: { forest, relief },
});
const ford: Place = { kind: 'ford' };
const junction: Place = { kind: 'junction' };
const gate: Place = { kind: 'gate' };
const border: Place = { kind: 'border' };
const confluence: Place = { kind: 'confluence' };

const reachOf = (items: DescriptionItem[]): number => items[items.length - 1]?.days ?? 0;
const path = (
  items: DescriptionItem[],
  end: DescriptionPath['end'] = 'unknown',
  extra: Partial<DescriptionPath> = {},
): DescriptionPath => ({
  via: 'trail',
  items,
  branches: [],
  end,
  reach: reachOf(items),
  toward: 'N',
  ...extra,
});
const river = (
  items: DescriptionItem[],
  end: DescriptionPath['end'],
  extra: Partial<DescriptionPath> = {},
): DescriptionPath => path(items, end, { via: 'river', ...extra });
const land = (items: DescriptionItem[]): DescriptionPath =>
  path(items, 'land', { via: 'land', toward: null });
const side = (s: Side, paths: DescriptionPath[], unknown = false): DescriptionSection => ({
  heading: { kind: 'side', side: s },
  paths,
  unknown,
});
const riverSection = (way: 'up' | 'down', p: DescriptionPath): DescriptionSection => ({
  heading: { kind: 'river', way },
  paths: [p],
  unknown: false,
});
const texts = (...sections: DescriptionSection[]): { heading: string; text: string }[] => {
  const description: WorldDescription = { today: TODAY, sections };
  return worldDescriptionText(description, OFFICIAL_WORLD).map((s) => ({ ...s }));
};
const one = (section: DescriptionSection): string => texts(section)[0]!.text;
const rv = { via: 'river' as const };
const ld = (bearing: DescriptionItem['bearing']): Partial<DescriptionItem> => ({
  via: 'land',
  bearing,
});
const merchants = { source: 'merchants' as const };

/**
 * Vzorek: ves na stezce sever–jih s řekou, která k ní teče od severu (brod na stezce den cesty
 * na sever) a odtéká k východu. Na severu rozcestí se třemi větvemi, průsmyk, zprávy kupců;
 * na jihu opuštěná ves a zastaralá zpráva; proti proudu soutok a pramen, po proudu hranice.
 */
function sampleVillage(): WorldDescription {
  const north = path(
    [
      item(gist('groves', 'hills'), 1),
      item(ford, 1),
      item(ves('Hrušov', 'Bořivoj'), 2),
      item(junction, 4),
    ],
    'junction',
    {
      branches: [
        path([item(ves('Kamenice', 'Vratislav'), 5, merchants), item(gate, 6, merchants)], 'gate'),
        path([], 'unknown', { toward: 'E', reach: 4 }),
        path([], 'trail-end', { toward: 'W', reach: 5 }),
      ],
    },
  );
  const northLand = land([
    item(gist('dense', 'hills'), 1, ld('NW')),
    item(gist('groves', 'flat'), 1, ld('NE')),
  ]);
  const south = path(
    [
      item(gist('dense', 'flat'), 1),
      item(ves('Lhota', 'Bořivoj', true), 2),
      item(ves('Bor', 'Soběslav'), 3, { stale: true, reportDay: 365 * 112 + 180 }),
    ],
    'unknown',
    { toward: 'S', reach: 5 },
  );
  const southLand = land([
    item(gist('dense', 'hills'), 1, ld('SW')),
    item(gist('dense', 'flat'), 1, ld('SE')),
  ]);
  const up = river(
    [item(confluence, 2, rv), item(ves('Mlýnec', 'Dobromil'), 3, { ...rv, ...merchants })],
    'source',
    { reach: 4 },
  );
  const down = river(
    [
      item(gist('open', 'flat'), 1, rv),
      item(ves('Brodce', null), 2, { ...rv, ...merchants }),
      item(border, 3, { ...rv, ...merchants }),
    ],
    'border',
    { toward: 'E' },
  );
  const east = land([
    item(gist('dense', 'mountains'), 1, ld('E')),
    item(ves('Skalice', 'Kojata'), 3, { ...ld('NE'), ...merchants }),
  ]);
  return {
    today: TODAY,
    sections: [
      side('N', [north, northLand]),
      side('S', [south, southLand]),
      riverSection('up', up),
      riverSection('down', down),
      side('E', [east]),
      side('W', [], true),
    ],
  };
}

describe('worldDescriptionText – vzorek vsi na stezce s řekou', () => {
  it('celý popis', () => {
    const result = worldDescriptionText(sampleVillage(), OFFICIAL_WORLD).map((s) => ({ ...s }));
    expect(result).toEqual([
      {
        heading: 'Na sever:',
        text:
          'Hned za námi vede stezka krajem hájů a kopců. Den cesty od nás přechází řeku brodem. ' +
          'O den dál leží ves Hrušov, vládne jí Bořivoj. O dva dny dál se stezka dělí. ' +
          'Jedna větev vede k severu – kupci vyprávějí, že den cesty po ní je ves Kamenice, jejím pánem je Vratislav. ' +
          'O den dál prý vede stezka k průsmyku na hranici – za ním jsou cizí země. ' +
          'Druhá vede k východu, tou jsme nešli. ' +
          'Třetí vede k západu a končí den cesty za rozcestím. ' +
          'Stranou od stezky je k severozápadu kraj lesů a kopců, k severovýchodu se terén srovnává a lesy řídnou v háje. ' +
          'Dál jsme nebyli.',
      },
      {
        heading: 'Na jih:',
        text:
          'Hned za námi vede stezka krajem lesů a rovin. Dva dny cesty po ní leží opuštěná ves Lhota. ' +
          'O den dál je ves Bor, jejím pánem je Soběslav (tak to bylo roku 612). ' +
          'Stezku pak známe ještě dva dny cesty. ' +
          'Stranou od stezky je k jihozápadu kraj lesů a kopců a k jihovýchodu se terén srovnává. ' +
          'Dál jsme nebyli.',
      },
      {
        heading: 'Proti proudu řeky:',
        text:
          'Dva dny cesty od nás se do řeky vlévá přítok. ' +
          'Kupci vyprávějí, že o den dál leží ves Mlýnec, vládne jí Dobromil. ' +
          'Ještě o den dál řeka pramení.',
      },
      {
        heading: 'Po proudu řeky:',
        text:
          'Hned za námi teče řeka krajem luk a rovin. ' +
          'Kupci vyprávějí, že dva dny cesty po ní leží ves Brodce. ' +
          'O den dál prý odtéká řeka za hranici světa.',
      },
      {
        heading: 'Na východ:',
        text:
          'Hned za námi je kraj lesů a hor. ' +
          'Kupci vyprávějí, že tři dny cesty k severovýchodu leží ves Skalice, vládne jí Kojata. ' +
          'Dál jsme nebyli.',
      },
      { heading: 'Na západ:', text: 'Nikdo z nás tam nebyl.' },
    ]);
  });
});

describe('worldDescriptionText', () => {
  it('vztah k rodu: naše ves, náš vazal, náš pán, nepřítel; neutrální beze změny', () => {
    const t = (relation?: HouseRelation, asleep = false): string =>
      one(side('N', [path([item(ves('Hrušov', 'Bořivoj', asleep, relation), 1)])]));
    expect(t('own')).toContain('leží naše ves Hrušov, vládne jí Bořivoj');
    expect(t('vassal')).toContain('leží ves Hrušov, vládne jí náš vazal Bořivoj');
    expect(t('lord')).toContain('leží ves Hrušov, vládne jí náš pán Bořivoj');
    expect(t('enemy')).toContain('leží ves Hrušov, vládne jí nepřítel Bořivoj');
    expect(t(undefined)).toContain('leží ves Hrušov, vládne jí Bořivoj');
    expect(t('own', true)).toContain('leží naše opuštěná ves Hrušov');
  });

  it('vztah u druhé věty o vsi (jejím pánem je)', () => {
    const text = one(
      side('N', [
        path([item(ves('A', 'Bořivoj'), 1), item(ves('B', 'Kojata', false, 'enemy'), 2)]),
      ]),
    );
    expect(text).toContain('jejím pánem je nepřítel Kojata');
  });

  it('ves po stezce a brod za ní – příklad návrhu', () => {
    const result = texts(side('N', [path([item(ves('Hrušov'), 1), item(ford, 1)])]));
    expect(result[0]).toEqual({
      heading: 'Na sever:',
      text: 'Den cesty po stezce leží ves Hrušov, vládne jí Bořivoj. Hned za vsí přechází stezka řeku brodem. Dál jsme nebyli.',
    });
  });

  it('vzdálenost – první místo od nás, další od předchozího, slovy do deseti', () => {
    const t = (days: number): string => one(side('E', [path([item(ves('Lhota'), days)])]));
    expect(t(2)).toContain('Dva dny cesty po stezce leží ves Lhota');
    expect(t(5)).toContain('Pět dní cesty po stezce');
    expect(t(10)).toContain('Deset dní cesty po stezce');
    expect(t(14)).toContain('14 dní cesty po stezce');
    const text = one(side('E', [path([item(ford, 1), item(ves('A'), 3), item(ves('B'), 15)])]));
    expect(text).toBe(
      'Den cesty od nás přechází stezka řeku brodem. O dva dny dál leží ves A, vládne jí Bořivoj. ' +
        'O 12 dní dál je ves B, jejím pánem je Bořivoj. Dál jsme nebyli.',
    );
  });

  it('úseky mají nadpisy stran a řeky', () => {
    const empty = (way: 'up' | 'down'): DescriptionSection => ({
      heading: { kind: 'river', way },
      paths: [],
      unknown: true,
    });
    const headings = texts(
      side('N', []),
      side('E', []),
      side('S', []),
      side('W', []),
      empty('up'),
      empty('down'),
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
    expect(one(side('S', [path([], 'unknown', { reach: 2 })]))).toBe(
      'Stezku známe dva dny cesty daleko, nic pozoruhodného na ní není.',
    );
  });

  it('ráz krajiny krajem – jedna mapa, stejný ráz sloučený, návrat „zase“', () => {
    expect(one(side('S', [land([item(gist('dense', 'hills'), 1, ld('S'))])]))).toBe(
      'Hned za námi je kraj lesů a kopců. Dál jsme nebyli.',
    );
    expect(one(side('N', [land([item(gist('open', 'flat'), 1, ld('NE'))])]))).toBe(
      'Hned za námi je k severovýchodu kraj luk a rovin. Dál jsme nebyli.',
    );
    const three = land([
      item(gist('groves', 'hills'), 1, ld('NW')),
      item(gist('groves', 'hills'), 1, ld('N')),
      item(gist('dense', 'mountains'), 1, ld('NE')),
    ]);
    expect(one(side('N', [three]))).toBe(
      'Hned za námi je k severozápadu i k severu kraj hájů a kopců, k severovýchodu kopce rostou v hory a háje houstnou v lesy. Dál jsme nebyli.',
    );
    const back = land([
      item(gist('dense', 'flat'), 1, ld('SW')),
      item(gist('dense', 'hills'), 1, ld('S')),
      item(gist('dense', 'flat'), 1, ld('SE')),
    ]);
    expect(one(side('S', [back]))).toBe(
      'Hned za námi je k jihozápadu kraj lesů a rovin, k jihu se terén zvedá do kopců a k jihovýchodu je zase kraj lesů a rovin. Dál jsme nebyli.',
    );
  });

  it('místa krajem se směrem a „Stejně daleko“', () => {
    const text = one(
      side('W', [
        land([
          item(ves('A'), 2, ld('W')),
          item(ford, 2, ld('W')),
          item(ves('B', null), 2, ld('SW')),
          item(gate, 4, ld('NW')),
        ]),
      ]),
    );
    expect(text).toBe(
      'Dva dny cesty k západu leží ves A, vládne jí Bořivoj. Hned za vsí je brod přes řeku. ' +
        'Stejně daleko k jihozápadu je ves B. ' +
        'Čtyři dny cesty k severozápadu je průsmyk na hranici – za ním jsou cizí země. Dál jsme nebyli.',
    );
  });

  it('zastaralá zpráva o vsi nese rok, čerstvá ne, místa bez vsi rok nemají', () => {
    const stale = { stale: true, reportDay: 0 };
    expect(one(side('N', [path([item(ves('Lhota'), 2, stale)])]))).toContain(
      'vládne jí Bořivoj (tak to bylo roku 500).',
    );
    expect(one(side('N', [path([item(ves('Lhota'), 2)])]))).not.toContain('roku');
    expect(one(side('N', [path([item(ford, 2, stale)])]))).not.toContain('roku');
  });

  it('zprávy kupců – „Kupci vyprávějí, že …“ jednou, dál „prý“', () => {
    const text = one(
      side('N', [
        path([
          item(ves('Hrušov'), 1, merchants),
          item(junction, 1, merchants),
          item(ves('Lhota'), 3, merchants),
          item(ves('Bor'), 4),
        ]),
      ]),
    );
    expect(text).toBe(
      'Kupci vyprávějí, že den cesty po stezce leží ves Hrušov, vládne jí Bořivoj. ' +
        'Hned za vsí se prý stezka dělí. O dva dny dál prý je ves Lhota, jejím pánem je Bořivoj. ' +
        'O den dál stojí ves Bor, vládne jí Bořivoj. Dál jsme nebyli.',
    );
  });

  it('opuštěná ves bez pána, dvě vsi na jedné mapě', () => {
    const text = one(side('W', [path([item(ves('Lhota', 'Bořivoj', true), 2)])]));
    expect(text).toContain('leží opuštěná ves Lhota.');
    expect(text).not.toContain('vládne');
    expect(one(side('W', [path([item(ves('A'), 2), item(ves('B', null), 2)])]))).toContain(
      'Hned vedle je i ves B.',
    );
  });

  it('průsmyk na hranici bez opakování konce', () => {
    const text = one(side('E', [path([item(ves('Lhota'), 1), item(gate, 2)], 'gate')]));
    expect(text).toBe(
      'Den cesty po stezce leží ves Lhota, vládne jí Bořivoj. O den dál vede stezka k průsmyku na hranici – za ním jsou cizí země.',
    );
    expect(text.match(/průsmyku/g)).toHaveLength(1);
    expect(one(side('E', [path([], 'gate')]))).toBe(
      'Stezka tu vede k průsmyku na hranici – za ním jsou cizí země.',
    );
  });

  it('za větou o rázu stezka podmětem neopakuje, u kupců ano; příklonka hned za „že“', () => {
    const named = (source: 'travel' | 'merchants'): string =>
      one(
        side('E', [
          path([item(gist('open', 'hills'), 1), item(junction, 3, { source })], 'junction'),
        ]),
      );
    expect(named('travel')).toBe(
      'Hned za námi vede stezka krajem luk a kopců. Tři dny cesty od nás se dělí.',
    );
    expect(named('merchants')).toBe(
      'Hned za námi vede stezka krajem luk a kopců. Kupci vyprávějí, že se tři dny cesty od nás stezka dělí.',
    );
  });

  it('větev krajem okolí a druhý brod na cestě', () => {
    const branches = [path([item(gist('dense', 'flat'), 2), item(ford, 3), item(ford, 4)])];
    const text = one(side('W', [path([item(junction, 1)], 'junction', { branches })]));
    expect(text).toBe(
      'Den cesty od nás se stezka dělí. Jedna větev vede k severu krajem lesů a rovin – ' +
        'dva dny cesty od rozcestí přechází řeku brodem. O den dál je další brod. Dál po ní jsme nebyli.',
    );
  });

  it('rozcestí – jedna dvojtečka nikde, větve se směrem', () => {
    const branches = [
      path([item(ves('A'), 3)], 'unknown', { toward: 'N', reach: 4 }),
      path([], 'joined', { toward: 'E', reach: 2 }),
    ];
    const text = one(side('N', [path([item(junction, 2)], 'junction', { branches })]));
    expect(text).toBe(
      'Dva dny cesty od nás se stezka dělí. ' +
        'Jedna větev vede k severu – den cesty po ní leží ves A, vládne jí Bořivoj. ' +
        'Pak ji známe ještě den cesty, dál jsme nebyli. ' +
        'Druhá vede k východu a napojí se na cestu, o které už byla řeč.',
    );
    expect(text).not.toContain(':');
  });

  it('řeka – pramen jen tam, kde je, soutok, odchod za hranici bez opakování', () => {
    const up = (p: DescriptionPath): string => one(riverSection('up', p));
    expect(up(river([], 'source', { reach: 0 }))).toBe('Řeka pramení u nás.');
    expect(up(river([], 'source', { reach: 3 }))).toBe('Řeka pramení tři dny cesty od nás.');
    expect(up(river([item(confluence, 2, rv)], 'source', { reach: 2 }))).toBe(
      'Dva dny cesty od nás se do řeky vlévá přítok. Tam řeka pramení.',
    );
    expect(up(river([item(confluence, 2, rv)], 'source', { reach: 5 }))).toBe(
      'Dva dny cesty od nás se do řeky vlévá přítok. O tři dny dál řeka pramení.',
    );
    expect(up(river([item(confluence, 2, rv)], 'unknown'))).toBe(
      'Dva dny cesty od nás se do řeky vlévá přítok. Dál proti proudu jsme nebyli.',
    );
    expect(up(river([item(ves('Mlýnec'), 1, rv)], 'source', { reach: 1 }))).toBe(
      'Den cesty po řece leží ves Mlýnec, vládne jí Bořivoj. Kousek nad vsí řeka pramení.',
    );
    const down = one(riverSection('down', river([item(border, 3, rv)], 'border')));
    expect(down).toBe('Tři dny cesty od nás odtéká řeka za hranici světa.');
    expect(down.match(/hranici/g)).toHaveLength(1);
    expect(one(riverSection('down', river([item(confluence, 1, rv)], 'unknown')))).toBe(
      'Den cesty od nás se řeka stéká s jinou řekou. Dál po proudu jsme nebyli.',
    );
  });

  it('řeky se jménem – nadpis, brod, soutok, pramen, hranice ve správném pádu', () => {
    const named = (way: 'up' | 'down', p: DescriptionPath, name = 'Brodava'): string[] => {
      const [section] = texts({
        heading: { kind: 'river', way, name },
        paths: [p],
        unknown: false,
      });
      return [section!.heading, section!.text];
    };
    const brodava = { river: 'Brodava' };
    // proti proudu: přítok se vlévá do řeky, řeka pramení
    expect(
      named(
        'up',
        river(
          [
            item({ kind: 'confluence', river: 'Brodava', tributaries: ['Lipice'] }, 2, rv),
            item({ kind: 'ford', ...brodava }, 3, rv),
          ],
          'source',
          { reach: 4, river: 'Brodava' },
        ),
      ),
    ).toEqual([
      'Proti proudu řeky Brodavy:',
      'Dva dny cesty od nás se do Brodavy vlévá Lipice. O den dál přechází Brodavu stezka brodem. ' +
        'Ještě o den dál Brodava pramení.',
    ]);
    // po proudu: naše řeka se vlévá do větší a dál se jmenuje po ní
    expect(
      named(
        'down',
        river(
          [
            item(gist('open', 'flat'), 1, rv),
            item(
              { kind: 'confluence', river: 'Jasenná', tributaries: ['Lipka', 'Brodava'] },
              1,
              rv,
            ),
            item({ kind: 'junction', river: 'Jasenná' }, 2, rv),
            item({ kind: 'border', river: 'Jasenná' }, 4, rv),
          ],
          'border',
          { river: 'Jasenná' },
        ),
        'Brodava',
      ),
    ).toEqual([
      'Po proudu řeky Brodavy:',
      'Hned za námi teče Brodava krajem luk a rovin. Den cesty od nás se vlévá do Jasenné. ' +
        'O den dál se u Jasenné rozbíhají stezky. O dva dny dál odtéká Jasenná za hranici světa.',
    ]);
    // po proudu: do naší řeky se vlévá menší, dál ji známe
    expect(
      named(
        'down',
        river(
          [item({ kind: 'confluence', river: 'Brodava', tributaries: ['Dubka', 'Lipná'] }, 1, rv)],
          'unknown',
          { reach: 3, river: 'Brodava' },
        ),
      )[1],
    ).toBe(
      'Den cesty od nás se do Brodavy vlévají Dubka a Lipná. ' +
        'Brodavu pak známe ještě dva dny cesty, dál po proudu jsme nebyli.',
    );
    // druhý soutok, kde naše řeka končí, se řekne celý
    expect(
      named(
        'down',
        river(
          [
            item({ kind: 'confluence', river: 'Brodava', tributaries: ['Dubka'] }, 1, rv),
            item({ kind: 'confluence', river: 'Jasenná', tributaries: ['Brodava'] }, 2, rv),
          ],
          'unknown',
          { river: 'Jasenná' },
        ),
      )[1],
    ).toBe(
      'Den cesty od nás se do Brodavy vlévá Dubka. O den dál se Brodava vlévá do Jasenné. ' +
        'Dál po proudu jsme nebyli.',
    );
    expect(named('up', river([], 'source', { reach: 0, river: 'Lipná' }), 'Lipná')).toEqual([
      'Proti proudu řeky Lipné:',
      'Lipná pramení u nás.',
    ]);
    // stezka a kraj: brod přes řeku, soutok dvou jmenovaných řek
    const trail = one(
      side('N', [
        path([
          item({ kind: 'ford', river: 'Lipice' }, 1),
          item({ kind: 'confluence', river: 'Brodava', tributaries: ['Dubka'] }, 2),
        ]),
        land([
          item({ kind: 'ford', river: 'Jasenná' }, 3, ld('NE')),
          item(
            { kind: 'confluence', river: 'Brodava', tributaries: ['Lipice', 'Dubka'] },
            4,
            ld('N'),
          ),
        ]),
      ]),
    );
    expect(trail).toContain('Den cesty od nás přechází stezka Lipici brodem.');
    expect(trail).toContain('O den dál se u stezky stékají Brodava a Dubka.');
    expect(trail).toContain('je brod přes Jasennou.');
    expect(trail).toContain('se stékají Brodava, Lipice a Dubka.');
    expect(trail).not.toContain('řek');
  });

  it('žádná dlouhá pomlčka ani „odtud“, nikde dvě dvojtečky', () => {
    const all = texts(...sampleVillage().sections)
      .map((s) => s.text)
      .join(' ');
    expect(all).not.toContain('—');
    expect(all).not.toContain('odtud');
    expect(all).not.toContain(':');
    expect(all).toContain('–');
  });
});
