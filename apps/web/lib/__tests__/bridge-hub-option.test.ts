import { describe, expect, it } from 'vitest';
import { BUILD_ITEMS, buildItemForKey } from '../build-items';
import { bridgeHubOption } from '../village-view';
import type { BuildOption } from '../village-view-types';

function option(blocked: string | null): BuildOption {
  return {
    laborManDays: 0,
    perHa: false,
    perSquare: false,
    upfront: [],
    blocked,
    affordable: blocked === null,
  };
}

describe('rozcestník mostů', () => {
  it('ikona je kamenný most, je-li dostupný, jinak dřevěný', () => {
    const both = bridgeHubOption({ bridge: option(null), 'stone-bridge': option(null) });
    expect(both.look).toEqual({ icon: 'most-kamenny', name: 'Mosty' });
    expect(both.affordable).toBe(true);
    const woodOnly = bridgeHubOption({
      bridge: option(null),
      'stone-bridge': option('Bez stavbyvedoucího huti.'),
    });
    expect(woodOnly.look?.icon).toBe('most');
    expect(woodOnly.affordable).toBe(true);
  });

  it('nejde-li žádný druh, je zašedlý s důvodem prvního nabízeného', () => {
    const hub = bridgeHubOption({
      bridge: option('Zatím neznámé.'),
      'stone-bridge': option('Chybí lom.'),
    });
    expect(hub.affordable).toBe(false);
    expect(hub.blocked).toBe('Chybí lom.');
  });

  it('mosty jsou druhy rozcestníku se zkratkami 8 a 9', () => {
    const hub = BUILD_ITEMS.find((i) => i.kind === 'bridge-hub');
    expect(hub?.placement === 'bridge-hub' && hub.variants.map((v) => v.id)).toEqual([
      'bridge',
      'stone-bridge',
    ]);
    expect(BUILD_ITEMS.filter((i) => i.hubOf === 'bridge-hub').map((i) => i.kind)).toEqual([
      'bridge',
      'stone-bridge',
    ]);
    expect(buildItemForKey({ code: 'Digit8' } as KeyboardEvent)?.kind).toBe('bridge');
    expect(buildItemForKey({ code: 'Digit9' } as KeyboardEvent)?.kind).toBe('stone-bridge');
  });
});
