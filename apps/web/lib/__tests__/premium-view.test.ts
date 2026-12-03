import { describe, expect, it } from 'vitest';
import { PREMIUM_ASSETS, PREMIUM_TYPES } from '@bohemia/game';
import {
  PREMIUM_ASSET_TEXTS,
  PREMIUM_TEXTS,
  premiumIcon,
  premiumIntroNotice,
  premiumIntroText,
  premiumLaterTip,
  premiumNowTip,
  premiumSiteSource,
  premiumSourceIcon,
  premiumSourceSrc,
} from '../premium-view';

// Co hráč vidí z prémiové krajiny (premium-landscapes.md – Co hráč vidí).

describe('představení prémiové krajiny', () => {
  it('jedna věta s ikonou typu jen u sídla s typem, dokud ves není založená', () => {
    expect(premiumIntroNotice('meander-spur', false)).toEqual({
      kind: 'premium-intro',
      tone: 'info',
      text: 'Krajina rodu: Skalní meandr – skalní ostrožna v ohybu řeky nad brodem.',
      icon: '/icons/premium/meander-spur.png',
    });
    expect(premiumIntroNotice(undefined, false)).toBeNull();
    expect(premiumIntroNotice('meander-spur', true)).toBeNull();
  });

  it('horský průsmyk jmenuje své assety – teď ruda, med a zvěř, později lom a zlato', () => {
    const pass = { type: 'mountain-pass' } as const;
    expect(premiumNowTip(pass)).toContain('ruda pro kováře');
    expect(premiumNowTip(pass)).toContain('med a vosk');
    expect(premiumNowTip(pass)).toContain('zvěř');
    expect(premiumLaterTip(pass)).toContain('Lom');
    expect(premiumLaterTip(pass)).toContain('zlato');
  });

  it('říční niva: víc prasat ze žaludů už hned (lužní les a doubravy), čluny později', () => {
    const floodplain = { type: 'river-floodplain' } as const;
    expect(premiumNowTip(floodplain)).toContain('víc prasat ze žaludů');
    expect(premiumLaterTip(floodplain)).not.toContain('žalud');
    expect(premiumLaterTip(floodplain)).toContain('Čluny');
  });

  it('každý typ má ikonu, krátký název a aspoň „hned“ nebo „později“', () => {
    for (const type of PREMIUM_TYPES) {
      const texts = PREMIUM_TEXTS[type];
      expect(texts.short.length).toBeLessThanOrEqual(18);
      expect(texts.now ?? texts.later).not.toBeNull();
      expect(premiumIcon(type)).toBe(`/icons/premium/${type}.png`);
      expect(premiumSourceIcon({ type })).toBe(type);
      expect(premiumIntroText(type)).toMatch(/^Krajina rodu: .+\.$/);
      expect(premiumIntroText(type)).not.toContain('—');
    }
  });

  it('prvek assetu ukazuje asset – vlastní ikona, krátký název a texty', () => {
    for (const asset of PREMIUM_ASSETS) {
      const texts = PREMIUM_ASSET_TEXTS[asset];
      expect(texts.short.length).toBeLessThanOrEqual(18);
      expect(texts.now ?? texts.later).not.toBeNull();
      expect(premiumSourceIcon({ asset })).toBe(asset);
    }
    expect(premiumNowTip({ asset: 'iron-ore' })).toBe(
      'Hned: Kovář potřebuje méně rudy – levnější nástroje',
    );
    expect(premiumNowTip({ asset: 'gold' })).toBe('Hned: zatím nic');
    expect(premiumLaterTip({ asset: 'bee-trees' })).toBe('Později: nic dalšího');
  });

  it('stezka nivy a meandru je asset obchodní stezka (ikona kupců), u průsmyku patří typu', () => {
    // Martin 2. 12. 2026: „Ano, dejme u nich stezku jako jeden z assetů“
    for (const type of ['river-floodplain', 'meander-spur'] as const) {
      expect(premiumSiteSource({ type, sites: [] }, 'route')).toEqual({ asset: 'trail' });
      expect(premiumSiteSource({ type, sites: [] }, 'ford')).toEqual({ type });
      // cestu od počátku má stezka, ne typ – na řece bez stezky by neplatila
      expect(premiumNowTip({ type })).not.toContain('Cesta');
    }
    expect(premiumSiteSource({ type: 'mountain-pass', sites: [] }, 'route')).toEqual({
      type: 'mountain-pass',
    });
    expect(PREMIUM_ASSET_TEXTS.trail.short).toBe('Obchodní stezka');
    expect(premiumNowTip({ asset: 'trail' })).toContain('Cesta od počátku');
    expect(premiumSourceSrc({ asset: 'trail' })).toBe('/icons/resources/merchants.png');
    expect(premiumSourceSrc({ asset: 'gold' })).toBe('/icons/premium/gold.png');
    expect(premiumSourceSrc({ type: 'confluence' })).toBe('/icons/premium/confluence.png');
  });
});
