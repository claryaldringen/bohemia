import { describe, expect, it } from 'vitest';
import { parseBurnBridgeInput } from '../campaign-input';

// Tvar vstupu „Zapálit most“ – smí-li hráč, ověří use-case `commandCampaign`.

const ID = '123e4567-e89b-12d3-a456-426614174000';

describe('parseBurnBridgeInput', () => {
  it('přijme celá čísla skupiny a mostu', () => {
    expect(parseBurnBridgeInput({ campaignId: ID, group: 0, bridge: 3 })).toEqual({
      campaignId: ID,
      command: { kind: 'burn-bridge', group: 0, bridge: 3 },
    });
  });

  it('odmítne necelá čísla, chybějící části a špatné číslo tažení', () => {
    expect(parseBurnBridgeInput({ campaignId: ID, group: 0.5, bridge: 3 })).toBeNull();
    expect(parseBurnBridgeInput({ campaignId: ID, group: 0 })).toBeNull();
    expect(parseBurnBridgeInput({ campaignId: 'x', group: 0, bridge: 3 })).toBeNull();
    expect(parseBurnBridgeInput(null)).toBeNull();
  });
});
