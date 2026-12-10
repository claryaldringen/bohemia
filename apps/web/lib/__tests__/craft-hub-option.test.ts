import { describe, expect, it } from 'vitest';
import { craftHubOption } from '../village-view';
import type { BuildOption } from '../village-view-types';

/** Nabídka řemeslné dílny – dnešní dílna a případně druhy (vypletená). */
function option(affordable: boolean, vypleteny?: boolean): BuildOption {
  return {
    laborManDays: 10,
    perHa: false,
    perSquare: false,
    upfront: [],
    blocked: null,
    affordable,
    ...(vypleteny === undefined
      ? {}
      : {
          variants: {
            vypleteny: { laborManDays: 12, upfront: [], affordable: vypleteny, blocked: null },
          },
        }),
  };
}

// Rozcestník Řemesla (Martin 10. 12. 2026): dostupný, když jde postavit aspoň jedno řemeslo.
describe('rozcestník Řemesla', () => {
  it('dostupný, když ves zaplatí aspoň jednu dílnu', () => {
    const hub = craftHubOption({ potter: option(false), smith: option(true) }, ['potter', 'smith']);
    expect(hub.affordable).toBe(true);
    expect(hub.blocked).toBeNull();
  });

  it('dílna jde, i když ves zaplatí jen vypletený druh', () => {
    const hub = craftHubOption({ smith: option(false, true) }, ['smith']);
    expect(hub.affordable).toBe(true);
  });

  it('žádnou dílnu ves nezaplatí – zašedlý bez vlastní ceny i důvodu', () => {
    const hub = craftHubOption({ potter: option(false), smith: option(false, false) }, [
      'potter',
      'smith',
    ]);
    expect(hub.affordable).toBe(false);
    expect(hub.blocked).toBeNull();
    expect(hub.upfront).toEqual([]);
  });

  it('dílna bez ceny (null) jde', () => {
    expect(craftHubOption({ smith: null }, ['smith']).affordable).toBe(true);
  });
});
