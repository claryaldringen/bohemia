import { describe, expect, it } from 'vitest';
import { NOT_YET_KNOWN } from '@bohemia/game';
import { buildItem, workshopChoice } from '../build-items';
import { dwellingHubOption, knownBuildOptions } from '../village-view';
import type { BuildOption } from '../village-view-types';

function option(blocked: string | null, variants?: BuildOption['variants']): BuildOption {
  return {
    laborManDays: 0,
    perHa: false,
    perSquare: false,
    upfront: [],
    blocked,
    affordable: blocked === null,
    ...(variants ? { variants } : {}),
  };
}

const variant = (blocked: string | null): NonNullable<BuildOption['variants']>[string] => ({
  laborManDays: 0,
  upfront: [],
  affordable: blocked === null,
  blocked,
});

describe('nabídka jen ze známých staveb (Martin 5. 12. 2026)', () => {
  it('stavba čekající na novinku chybí, zašednutí z jiných důvodů zůstává', () => {
    const known = knownBuildOptions({
      vineyard: option(NOT_YET_KNOWN),
      minter: option(NOT_YET_KNOWN),
      quarry: option('Mapa nemá skalní výchoz.'),
      field: option(null),
    });
    expect(Object.keys(known).sort()).toEqual(['field', 'quarry']);
  });

  it('obydlí: neznámý vypletený dům a srub z rozcestníku zmizí', () => {
    const hub = dwellingHubOption(
      knownBuildOptions({
        zemnice: option(null),
        polozemnice: option(null),
        vypleteny: option(NOT_YET_KNOWN),
        srub: option(NOT_YET_KNOWN),
      }),
    );
    expect(Object.keys(hub.variants ?? {}).sort()).toEqual(['polozemnice', 'zemnice']);
  });

  it('dílna: neznámé druhy zmizí, s jediným druhem klik i zkratka staví rovnou', () => {
    const smith = buildItem('smith');
    if (smith.placement !== 'workshop') throw new Error('Kovář je dílna.');
    const known = knownBuildOptions({
      smith: option(null, {
        vypleteny: variant(NOT_YET_KNOWN),
        srub: variant(NOT_YET_KNOWN),
      }),
    }).smith;
    expect(known?.variants).toEqual({});
    expect(workshopChoice(smith, known)).toEqual({ kind: 'start', type: 'polozemnice' });
    expect(workshopChoice(smith, known, 'vypleteny')).toEqual({ kind: 'denied' });
    const wattle = knownBuildOptions({
      smith: option(null, { vypleteny: variant(null), srub: variant(NOT_YET_KNOWN) }),
    }).smith;
    expect(Object.keys(wattle?.variants ?? {})).toEqual(['vypleteny']);
    expect(workshopChoice(smith, wattle)).toEqual({ kind: 'hub' });
    expect(workshopChoice(smith, wattle, 'srub')).toEqual({ kind: 'denied' });
  });
});
