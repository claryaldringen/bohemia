import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  PREMIUM_LAYER_VERSION,
  premiumFeaturesOf,
} from '@bohemia/game';
import { parseAssets, parsePremium, premiumOverlay } from '../dev-premium';
import { DEV_SKELETONS } from '../dev-skeleton';

describe('prémiové krajiny na /dev/landscape', () => {
  it('?premium= přijme jen typ katalogu, jinak průměrná krajina', () => {
    expect(parsePremium('mountain-pass')).toBe('mountain-pass');
    expect(parsePremium('confluence')).toBe('confluence');
    expect(parsePremium(undefined)).toBeUndefined();
    expect(parsePremium('')).toBeUndefined();
    expect(parsePremium('zlato')).toBeUndefined();
    // zaniklý typ (2. 12. 2026) – průměrná krajina
    expect(parsePremium('ford-hill')).toBeUndefined();
  });

  it('?assets= přijme známé assety v daném pořadí bez opakování', () => {
    expect(parseAssets('gold,clay')).toEqual(['gold', 'clay']);
    expect(parseAssets(' quarry , gold-stream,quarry,bee-trees')).toEqual(['quarry', 'bee-trees']);
    expect(parseAssets(undefined)).toEqual([]);
    expect(parseAssets('')).toEqual([]);
  });

  it('překryv prvků: obrysy, osy a kroužky míst; řeka bez osy (je to voda), průměrná nic', () => {
    expect(premiumOverlay(generateLandscape(42))).toEqual([]);
    const l = generateLandscape(
      42,
      { ...CURRENT_LAYER_VERSIONS, skeleton: 1, premium: PREMIUM_LAYER_VERSION },
      'meander-spur',
      DEV_SKELETONS.ford,
    );
    const overlay = premiumOverlay(l);
    const sites = premiumFeaturesOf(l)!.sites;
    // řeka (osa) vypadne, brod kroužek, ostrožna obrys
    expect(sites.some((s) => s.kind === 'river')).toBe(true);
    expect(overlay.length).toBeGreaterThan(0);
    expect(overlay.length).toBeLessThan(2 * sites.length);
    for (const sector of overlay) expect(sector.lines?.[0]?.length).toBeGreaterThan(1);
  });

  it('překryv assetů na mapě bez typu – osy zvěřních stezek jako otevřené čáry', () => {
    const l = generateLandscape(42, CURRENT_LAYER_VERSIONS, undefined, null, [
      { asset: 'hunting-ground', size: 1 },
    ]);
    const overlay = premiumOverlay(l);
    expect(overlay.length).toBeGreaterThan(0);
    expect(overlay.some((s) => s.open)).toBe(true);
  });
});
